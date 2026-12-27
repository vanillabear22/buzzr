import type { Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { secretPriceRange, secretTargets } from './rules.ts';
import { currentQuestion, finalAnswerShown } from './show.ts';
import type { State } from './state.ts';
import { questionTimer } from './timers.ts';

/** Автоведущий: какой ход и когда он сделает. Ходит теми же действиями, что и человек, через тот же `reduce`. */

const ROUND_INTRO_MS = 5000;
const NO_BUZZ_MS = 2000;
const AWAIT_REVEAL_MS = 1500;
const REVEAL_MS = 5000;
const JUDGED_MS = 1500;
const NEXT_REVEALED_MS = 4000;
/** Выбирающего удалили: ждать некого. */
const NO_CHOOSER_MS = 3000;
/** Телефон отправляет набранное в конце отсчёта: столько ждём этот ответ в пути. */
const ANSWER_GRACE_MS = 2000;

type WithoutTime<T> = T extends unknown ? Omit<T, 'at'> : never;
type AutoMove = WithoutTime<Extract<Action, { type: 'next' | 'reveal' | 'judge' | 'pick' | 'giveSecret' | 'choosePrice' }>>;

const pickRandom = <T>(items: readonly T[], random: number): T | undefined => items[Math.floor(random * items.length)];

/** `null` — ходить нечем: ведёт человек, ждут игроков, вердикта или обычного срока (`nextDeadline`). `random` — [0, 1), от сервера. */
export function autoHostMove(state: State, random = 0): { at: number; move: AutoMove } | null {
  const { phase, game, settings } = state;
  if (state.hostMode !== 'auto' || state.pausedAt !== null || !game) return null;
  const after = (ms: number, move: AutoMove | null) => move && { at: state.stepAt + ms, move };
  const next: AutoMove = { type: 'next', random };
  const afterReveal = () => (state.revealShownAt === null ? null : { at: Math.max(state.stepAt + REVEAL_MS, state.revealShownAt), move: next });
  const turnMs = game.chooserId === null ? NO_CHOOSER_MS : settings.stakeSec * 1000;

  if (phase.kind === 'roundIntro') return after(ROUND_INTRO_MS, next);
  if (phase.kind === 'board') {
    const cell = pickRandom((game.pack.rounds[game.roundIndex]?.themes ?? []).flatMap((theme, themeIndex) =>
      theme.questions.flatMap((_, questionIndex) => (game.played.includes(`${themeIndex}:${questionIndex}`) ? [] : [{ themeIndex, questionIndex }]))), random);
    return after(turnMs, cell ? { type: 'pick', ...cell } : null);
  }
  if (phase.kind === 'final') {
    if (phase.step.kind === 'judge') return after(JUDGED_MS, judged(phase) ? next : null);
    if (phase.step.kind !== 'reveal') return null;
    return finalAnswerShown(phase) ? afterReveal() : after(NEXT_REVEALED_MS, next);
  }
  const question = currentQuestion(state);
  if (phase.kind !== 'question' || !question) return null;
  const { step } = phase;
  switch (step.kind) {
    case 'open':
      return after(NO_BUZZ_MS, step.buzzTimedOut && step.buzzes.length === 0 ? { type: 'reveal' } : null);
    case 'answering': {
      const timer = step.text === undefined ? questionTimer(state, step) : null;
      return timer && { at: timer.startedAt + timer.durationMs + ANSWER_GRACE_MS, move: { type: 'judge', correct: false } };
    }
    case 'awaitReveal':
      return after(AWAIT_REVEAL_MS, { type: 'reveal' });
    case 'reveal':
      return afterReveal();
    case 'secretGive': {
      const targetId = pickRandom(secretTargets(state.players, question, game.chooserId), random);
      return after(turnMs, targetId === undefined ? null : { type: 'giveSecret', targetId });
    }
    case 'secretPrice':
      return after(settings.stakeSec * 1000, { type: 'choosePrice', price: secretPriceRange(question).min });
    case 'groupJudge':
      return after(JUDGED_MS, phase.group && judged(phase.group) ? next : null);
    case 'groupReveal':
      return after(NEXT_REVEALED_MS, next);
    default:
      return null;
  }
}

/** Время хода игрока, за которого потом сходит автоведущий: выбор вопроса, передача кота и его цена. */
export function autoTurnTimer(state: State): { startedAt: number; durationMs: number } | null {
  const { phase, game } = state;
  const choosing = phase.kind === 'board' || (phase.kind === 'question' && phase.step.kind === 'secretGive');
  const pricing = phase.kind === 'question' && phase.step.kind === 'secretPrice';
  if (state.hostMode !== 'auto' || !(pricing || (choosing && game?.chooserId))) return null;
  return { startedAt: state.stepAt, durationMs: state.settings.stakeSec * 1000 };
}

function judged({ participants, verdicts }: { participants: readonly string[]; verdicts: Record<string, boolean> }): boolean {
  return participants.every((id) => verdicts[id] !== undefined);
}

/** Письменные ответы без вердикта при автоведущем; `failed` — модель не справилась, решает человек. */
function unjudged({ phase, hostMode }: State): { playerId: string; answer: string; failed: boolean }[] {
  if (hostMode !== 'auto') return [];
  const written = phase.kind === 'final' && phase.step.kind === 'judge' ? phase
    : phase.kind === 'question' && phase.step.kind === 'groupJudge' ? phase.group : null;
  if (written) return written.participants.filter((id) => written.verdicts[id] === undefined)
    .map((id) => ({ playerId: id, answer: written.answers[id] ?? '', failed: written.judgeFailed.includes(id) }));
  if (phase.kind !== 'question' || phase.step.kind !== 'answering' || phase.step.text === undefined) return [];
  return [{ playerId: phase.step.playerId, answer: phase.step.text, failed: phase.step.judgeFailed === true }];
}

/** Игра стоит, пока человек не вынесет вердикт с пульта. */
export const waitsForHost = (state: State): boolean => unjudged(state).some((item) => item.failed);

/** Ответ, который должна оценить модель. `key` отличает его от любого другого ответа этой комнаты. */
export interface PendingAnswer {
  key: string;
  playerId: string;
  /** Каким действием вынести вердикт. */
  action: 'judge' | 'groupJudge';
  theme: string;
  question: Question;
  answer: string;
}

/** Что оценить модели сейчас; `[]` — нечего. */
export function pendingAnswers(state: State): PendingAnswer[] {
  const { phase, game } = state;
  const question = currentQuestion(state);
  if (!game || !question || (phase.kind !== 'question' && phase.kind !== 'final') || phase.themeIndex === null) return [];
  const place = [game.id, game.roundIndex, phase.themeIndex, phase.kind === 'question' ? phase.questionIndex : 0];
  const theme = question.theme ?? game.pack.rounds[game.roundIndex]?.themes[phase.themeIndex]?.name ?? '';
  const action = phase.kind === 'question' && phase.step.kind === 'answering' ? 'judge' : 'groupJudge';
  return unjudged(state).filter((item) => !item.failed)
    .map(({ playerId, answer }) => ({ key: JSON.stringify([...place, playerId, answer]), playerId, action, theme, question, answer }));
}
