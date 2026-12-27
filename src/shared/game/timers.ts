import { BUZZ_WINDOW_MS, QUESTION_INTRO_MS } from './config.ts';
import type { Game, State, Step } from './state.ts';
import { finalTimer } from './final.ts';
import { frameEnds } from './frames.ts';
import { countdownStart, showDeadline } from './show.ts';

export interface Deadline {
  /** Когда серверу прислать действие `timeout` (мс, в шкале `at`). */
  at: number;
}

/** Конец времени раунда; `null`, если ограничения нет или раунд ещё не начат. Финал не ограничивается. */
export function roundEnd(state: State, game: Game): number | null {
  const { roundMin } = state.settings;
  if (roundMin <= 0 || game.roundStartedAt === null) return null;
  if (game.pack.rounds[game.roundIndex]?.kind === 'final') return null;
  return game.roundStartedAt + roundMin * 60000;
}

/** Начало отсчёта шага вопроса; `null` — вопрос ещё показывают. */
function startOf({ phase, settings }: State, startedAt: number): number | null {
  return phase.kind === 'question' ? countdownStart(settings, phase, startedAt) : startedAt;
}

/** Конец показа темы и цены, а в самом чтении — срок автооткрытия кнопок; `null`, если их открывает ведущий или вопрос ещё показывают. */
export function readingEnd(state: State, step: Extract<Step, { kind: 'reading' }>): number | null {
  if (step.intro) return step.startedAt + QUESTION_INTRO_MS;
  const { openButtons, openDelaySec } = state.settings;
  const from = startOf(state, step.startedAt);
  return openButtons === 'auto' && from !== null ? from + openDelaySec * 1000 : null;
}

/** Конец отсчёта до первого нажатия. Нажатия принимаются и до его начала, и после конца. */
export function buzzCountdownEnd(state: State, step: Extract<Step, { kind: 'open' }>): number | null {
  const from = startOf(state, step.openedAt);
  return step.buzzTimedOut || step.buzzes.length > 0 || from === null ? null : from + state.settings.buzzSec * 1000;
}

/** Отсчёт шага вопроса; `null` — его нет. */
export function questionTimer(state: State, step: Step): { startedAt: number; durationMs: number } | null {
  const { phase, settings } = state;
  const timer = (startedAt: number | null, seconds: number) => (startedAt === null ? null : { startedAt, durationMs: seconds * 1000 });
  if (step.kind === 'open') {
    return buzzCountdownEnd(state, step) === null ? null : timer(startOf(state, step.openedAt), settings.buzzSec);
  }
  if (step.kind === 'answering') {
    // нажавший отвечает сразу, а вопрос одного игрока появляется вместе с этим шагом
    const solo = phase.kind === 'question' && phase.solo;
    return solo ? timer(startOf(state, step.startedAt), settings.specialSec) : timer(step.startedAt, settings.answerSec);
  }
  if (step.kind === 'groupStake') return timer(step.startedAt, settings.finalStakeSec);
  if (step.kind === 'groupAnswer') return timer(startOf(state, step.startedAt), settings.finalAnswerSec);
  if (step.kind === 'stake') return timer(step.turnStartedAt, settings.stakeSec);
  return null;
}

/**
 * Когда сменить кадр: кадры делят отсчёт шага поровну. `null` — отсчёта нет или кадр последний.
 * Пока отвечает нажавший, кадры стоят; у вопроса с одним отвечающим другого отсчёта не будет.
 */
export function nextFrameAt(state: State): number | null {
  const { phase, game } = state;
  if (phase.kind !== 'question' || !game || phase.frame === 'all') return null;
  if (phase.step.kind === 'stake' || phase.step.kind === 'groupStake' || (phase.step.kind === 'answering' && !phase.solo)) return null;
  const timer = questionTimer(state, phase.step);
  const question = game.pack.rounds[game.roundIndex]?.themes[phase.themeIndex]?.questions[phase.questionIndex];
  const count = frameEnds(question?.content ?? []).length;
  const next = phase.frame + 1;
  return timer && next < count ? timer.startedAt + (timer.durationMs * next) / count : null;
}

/**
 * Ближайший дедлайн, после которого нужен `timeout`: смена кадра, конец окна одновременных нажатий,
 * конец отсчёта до первого нажатия, ход ставки/финала или конец времени раунда на табло.
 * Таймера ответа (`answerSec`, `specialSec`) нет: он только для отображения.
 */
export function nextDeadline(state: State): Deadline | null {
  // на паузе (ведущий отключился) время стоит: сроков нет
  if (state.pausedAt !== null) return null;
  const step = stepDeadline(state);
  const show = showDeadline(state);
  return show !== null && (step === null || show < step.at) ? { at: show } : step;
}

function stepDeadline(state: State): Deadline | null {
  const { phase, settings } = state;
  // кадры сменяются до конца отсчёта, поэтому их срок всегда ближе остальных
  const frameAt = nextFrameAt(state);
  if (frameAt !== null) return { at: frameAt };
  if (phase.kind === 'final') {
    const timer = finalTimer(phase, settings);
    return timer && { at: timer.startedAt + timer.durationMs };
  }
  if (phase.kind === 'board' && state.game) {
    const end = roundEnd(state, state.game);
    return end === null ? null : { at: end };
  }
  if (phase.kind === 'question' && phase.step.kind === 'reading') {
    const end = readingEnd(state, phase.step);
    return end === null ? null : { at: end };
  }
  if (phase.kind === 'question' && phase.step.kind === 'stake') {
    return { at: phase.step.turnStartedAt + settings.stakeSec * 1000 };
  }
  if (phase.kind === 'question' && (phase.step.kind === 'groupStake' || phase.step.kind === 'groupAnswer')) {
    const timer = questionTimer(state, phase.step);
    return timer && { at: timer.startedAt + timer.durationMs };
  }
  if (phase.kind !== 'question' || phase.step.kind !== 'open') return null;
  const { step } = phase;
  const first = step.buzzes[0];
  if (first) return { at: first.at + BUZZ_WINDOW_MS };
  const end = buzzCountdownEnd(state, step);
  return end === null ? null : { at: end };
}
