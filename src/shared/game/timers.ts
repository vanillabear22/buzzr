import { BUZZ_WINDOW_MS } from './config.ts';
import type { Game, State, Step } from './state.ts';
import { finalTimer } from './final.ts';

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

/** Срок автооткрытия кнопок в чтении; `null`, если кнопки открывает ведущий. */
export function readingEnd(state: State, step: Extract<Step, { kind: 'reading' }>): number | null {
  const { openButtons, openDelaySec } = state.settings;
  return openButtons === 'auto' ? step.startedAt + openDelaySec * 1000 : null;
}

/**
 * Ближайший дедлайн, после которого нужен `timeout`: конец окна одновременных нажатий,
 * тайм-аут «никто не нажал», ход ставки/финала или конец времени раунда на табло.
 * Таймера ответа (`answerSec`) нет: он только для отображения.
 */
export function nextDeadline(state: State): Deadline | null {
  const { phase, settings } = state;
  // на паузе (ведущий отключился) время стоит: сроков нет
  if (state.pausedAt !== null) return null;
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
  if (phase.kind !== 'question' || phase.step.kind !== 'open') return null;
  const { step } = phase;
  const first = step.buzzes[0];
  return { at: first ? first.at + BUZZ_WINDOW_MS : step.openedAt + settings.buzzSec * 1000 };
}
