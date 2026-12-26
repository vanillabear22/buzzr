import type { Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { FINAL_ANSWER_MAX_LENGTH } from './config.ts';
import type { ReduceResult } from './result.ts';
import { checkAnswer } from './rules.ts';
import type { Game, Group, Phase, State, Step } from './state.ts';

/** Письменные ответы участников: одна механика у финала и групповых вопросов раунда. */
type Written = Pick<Group, 'participants' | 'answers' | 'verdicts'>;

/**
 * Принимает ответ участника, а без него (время вышло) считает недостающие ответы пустыми. Когда сдали все,
 * выставляет вердикты системы. `null` — ответ слишком длинный или не из вариантов.
 */
export function takeAnswer(question: Question | undefined, written: Written, sent: { playerId: string; text: string } | null) {
  const { participants } = written;
  const answers = { ...written.answers };
  const verdicts = { ...written.verdicts };
  if (sent) {
    const text = sent.text.trim();
    if (sent.text.length > FINAL_ANSWER_MAX_LENGTH) return null;
    if (question?.options && !question.options.some((option) => option.label === text)) return null;
    answers[sent.playerId] = text;
  } else for (const id of participants) answers[id] ??= '';
  const done = participants.every((id) => answers[id] !== undefined);
  if (done) for (const id of participants) {
    const correct = question ? checkAnswer(question, answers[id] ?? '') : null;
    if (correct !== null) verdicts[id] = correct;
  }
  return { answers, verdicts, done };
}

/** Группа выбранного вопроса; `null` — его играют по обычным правилам. Дальше решает группа, а не тип и не настройка. */
export function startGroup({ players, settings }: State, question: Question): Group | null {
  if (question.type !== 'forAll' && !(settings.optionsForAll && question.type === 'simple' && question.options)) return null;
  const connected = players.filter((player) => player.connected);
  const participants = (connected.length > 0 ? connected : players).map((player) => player.id);
  return { participants, answers: {}, answeredAt: {}, verdicts: {} };
}

/** Чей верный ответ пришёл раньше других; `null` — верных нет. */
export function firstCorrect({ participants, answeredAt, verdicts }: Group): string | null {
  const time = (id: string) => answeredAt[id] ?? Infinity;
  return participants.filter((id) => verdicts[id]).sort((a, b) => time(a) - time(b))[0] ?? null;
}

type QuestionPhase = Extract<Phase, { kind: 'question' }>;
type GroupAction = Extract<Action, { type: 'groupAnswer' | 'groupJudge' | 'timeout' }>;

/** Ответы и проверка группового вопроса; раскрытие — общий `next`. */
export function playGroup(state: State, phase: QuestionPhase, group: Group, game: Game, question: Question | undefined, action: GroupAction): ReduceResult {
  const wrong: ReduceResult = { ok: false, error: { code: 'wrong_phase' } };
  const { step } = phase;
  const change = (updates: Partial<Group>, next: Step = step): ReduceResult =>
    ({ ok: true, state: { ...state, game, phase: { ...phase, group: { ...group, ...updates }, step: next } } });
  if (action.type !== 'timeout' && !group.participants.includes(action.playerId)) {
    return { ok: false, error: { code: 'not_participant' } };
  }
  if (action.type === 'groupJudge') {
    return step.kind === 'groupJudge' ? change({ verdicts: { ...group.verdicts, [action.playerId]: action.correct } }) : wrong;
  }
  if (step.kind !== 'groupAnswer') return wrong;
  const expired = (state.pausedAt ?? action.at) >= step.startedAt + state.settings.finalAnswerSec * 1000;
  if (action.type === 'timeout' ? !expired : expired) return wrong;
  const taken = takeAnswer(question, group, action.type === 'timeout' ? null : action);
  if (!taken) return wrong;
  const { answers, verdicts, done } = taken;
  const answeredAt = action.type === 'timeout' ? group.answeredAt : { ...group.answeredAt, [action.playerId]: action.at };
  return change({ answers, verdicts, answeredAt }, done ? { kind: 'groupJudge' } : step);
}
