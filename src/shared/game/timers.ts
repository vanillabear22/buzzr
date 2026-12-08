import { BUZZ_TIMEOUT_MS, BUZZ_WINDOW_MS } from './config.ts';
import type { State } from './state.ts';
import { finalTimer } from './final.ts';
import { STAKE_TURN_MS } from './config.ts';

export interface Deadline {
  /** Когда серверу прислать действие `timeout` (мс, в шкале `at`). */
  at: number;
}

/**
 * Ближайший дедлайн, после которого нужен `timeout`: конец окна одновременных нажатий
 * или тайм-аут «никто не нажал». Таймера ответа (ANSWER_TIME_MS) нет: он только для отображения.
 */
export function nextDeadline(state: State): Deadline | null {
  const { phase } = state;
  if (phase.kind === 'final') {
    const timer = finalTimer(phase);
    return timer && { at: timer.startedAt + timer.durationMs };
  }
  if (phase.kind === 'question' && phase.step.kind === 'stake') return { at: phase.step.turnStartedAt + STAKE_TURN_MS };
  if (phase.kind !== 'question' || phase.step.kind !== 'open') return null;
  const { step } = phase;
  const first = step.buzzes[0];
  return { at: first ? first.at + BUZZ_WINDOW_MS : step.openedAt + BUZZ_TIMEOUT_MS };
}
