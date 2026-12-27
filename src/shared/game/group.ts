import type { Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { FINAL_ANSWER_MAX_LENGTH } from './config.ts';
import type { ReduceResult } from './result.ts';
import { checkAnswer, turnOrder } from './rules.ts';
import { countdownStart } from './show.ts';
import type { Game, Group, HostMode, Phase, State, Step } from './state.ts';

/** Письменные ответы участников: одна механика у финала и групповых вопросов раунда. */
type Written = Pick<Group, 'participants' | 'answers' | 'verdicts'>;

/**
 * Принимает ответ участника, а без него (время вышло) считает недостающие ответы пустыми. Когда сдали все,
 * выставляет вердикты системы. `null` — ответ слишком длинный или не из вариантов.
 */
export function takeAnswer(question: Question | undefined, written: Written, hostMode: HostMode,
  sent: { playerId: string; text: string } | null) {
  const { participants } = written;
  const answers = { ...written.answers };
  if (sent) {
    const text = sent.text.trim();
    if (sent.text.length > FINAL_ANSWER_MAX_LENGTH) return null;
    if (question?.options && !question.options.some((option) => option.label === text)) return null;
    answers[sent.playerId] = text;
  } else for (const id of participants) answers[id] ??= '';
  const done = participants.every((id) => answers[id] !== undefined);
  return { answers, verdicts: done ? systemVerdicts(question, { ...written, answers }, hostMode) : written.verdicts, done };
}

/** Вынесенные вердикты и те, что система может добавить сама, сверив ответ с пакетом. */
export function systemVerdicts(question: Question | null | undefined, { participants, answers, verdicts }: Written, hostMode: HostMode) {
  const all = { ...verdicts };
  for (const id of participants) {
    const correct = question ? checkAnswer(question, answers[id] ?? '', hostMode) : null;
    if (correct !== null) all[id] ??= correct;
  }
  return all;
}

/** Вердикт участнику; пустая причина стирает причину предыдущего вердикта. */
export function withVerdict<T extends Pick<Group, 'verdicts' | 'reasons'>>({ verdicts, reasons }: T,
  { playerId, correct, reason }: { playerId: string; correct: boolean; reason?: string | undefined }) {
  return { verdicts: { ...verdicts, [playerId]: correct }, reasons: { ...reasons, [playerId]: reason ?? '' } };
}

/**
 * Принимает ставку участника, а без неё (время вышло) ставит за остальных минимум. `null` — ставка вне пределов.
 */
export function takeStake(participants: readonly string[], before: Record<string, number>, min: number,
  sent: { playerId: string; amount: number; max: number } | null) {
  const stakes = { ...before };
  if (sent) {
    if (!Number.isInteger(sent.amount) || sent.amount < min || sent.amount > sent.max) return null;
    stakes[sent.playerId] = sent.amount;
  } else for (const id of participants) stakes[id] ??= min;
  return { stakes, done: participants.every((id) => stakes[id] !== undefined) };
}

/** Группа выбранного вопроса; `null` — его играют по обычным правилам. Дальше решает группа, а не тип и не настройка. */
export function startGroup({ players, settings }: State, question: Question): Group | null {
  const { type, price } = question;
  if (type !== 'forAll' && type !== 'stakeAll' && !(settings.optionsForAll && type === 'simple' && question.options)) return null;
  const connected = players.filter((player) => player.connected);
  const present = connected.length > 0 ? connected : players;
  const empty = { answers: {}, answeredAt: {}, verdicts: {}, judgeFailed: [], reasons: {} };
  const able = type === 'stakeAll' ? present.filter((player) => player.score >= price) : [];
  // поставить не может никто — играют как `forAll`, иначе ячейка пропала бы
  if (able.length === 0) return { ...empty, participants: present.map((player) => player.id), stakes: null, stakeLimits: {} };
  return { ...empty, participants: turnOrder(able, null), stakes: {}, stakeLimits: Object.fromEntries(able.map(({ id, score }) => [id, score])) };
}

/** Чей верный ответ пришёл раньше других; `null` — верных нет. */
export function firstCorrect({ participants, answeredAt, verdicts }: Group): string | null {
  const time = (id: string) => answeredAt[id] ?? Infinity;
  return participants.filter((id) => verdicts[id]).sort((a, b) => time(a) - time(b))[0] ?? null;
}

type QuestionPhase = Extract<Phase, { kind: 'question' }>;
type GroupAction = Extract<Action, { type: 'groupStake' | 'groupAnswer' | 'groupJudge' | 'timeout' }>;

/** Ставки, ответы и проверка группового вопроса; раскрытие — общий `next`. */
export function playGroup(state: State, phase: QuestionPhase, group: Group, game: Game, question: Question | undefined, action: GroupAction): ReduceResult {
  const wrong: ReduceResult = { ok: false, error: { code: 'wrong_phase' } };
  const { step } = phase;
  const change = (updates: Partial<Group>, next: Step = step): ReduceResult =>
    ({ ok: true, state: { ...state, game, phase: { ...phase, group: { ...group, ...updates }, step: next } } });
  if (action.type !== 'timeout' && !group.participants.includes(action.playerId)) {
    return { ok: false, error: { code: 'not_participant' } };
  }
  if (action.type === 'groupJudge') {
    return step.kind === 'groupJudge' ? change(withVerdict(group, action)) : wrong;
  }
  if (step.kind !== 'groupStake' && step.kind !== 'groupAnswer') return wrong;
  const { finalStakeSec, finalAnswerSec } = state.settings;
  const from = step.kind === 'groupStake' ? step.startedAt : countdownStart(state.settings, phase, step.startedAt);
  const expired = from !== null
    && (state.pausedAt ?? action.at) >= from + (step.kind === 'groupStake' ? finalStakeSec : finalAnswerSec) * 1000;
  if (action.type === 'timeout' ? !expired : expired) return wrong;
  if (step.kind === 'groupStake') {
    if (action.type === 'groupAnswer') return wrong;
    const taken = takeStake(group.participants, group.stakes ?? {}, question?.price ?? 0,
      action.type === 'timeout' ? null : { ...action, max: group.stakeLimits[action.playerId] ?? 0 });
    if (!taken) return { ok: false, error: { code: 'invalid_stake' } };
    // без `intro`: тему и цену видели, пока ставили
    return change({ stakes: taken.stakes }, taken.done ? { kind: 'reading', startedAt: action.at } : step);
  }
  if (action.type === 'groupStake') return wrong;
  const taken = takeAnswer(question, group, state.hostMode, action.type === 'timeout' ? null : action);
  if (!taken) return wrong;
  const { answers, verdicts, done } = taken;
  const answeredAt = action.type === 'timeout' ? group.answeredAt : { ...group.answeredAt, [action.playerId]: action.at };
  return change({ answers, verdicts, answeredAt }, done ? { kind: 'groupJudge' } : step);
}
