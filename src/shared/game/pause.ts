import type { Action } from './actions.ts';
import type { Phase, State, Step } from './state.ts';

/**
 * Пауза, пока нет ведущего: отметка времени `m`, поставленная до паузы, сдвигается на её длительность,
 * поставленная во время паузы (сдача ставок финала) считается поставленной в момент возврата.
 */
export function resumeTimes(state: State, at: number): State {
  const pausedAt = state.pausedAt;
  if (pausedAt === null) return state;
  const shift = (m: number) => m + at - Math.max(m, pausedAt);
  const shiftAll = (record: Record<string, number>) =>
    Object.fromEntries(Object.entries(record).map(([id, m]) => [id, shift(m)]));
  const buzzes = (list: readonly { playerId: string; at: number }[]) => list.map((b) => ({ ...b, at: shift(b.at) }));

  const step = (s: Step): Step => {
    switch (s.kind) {
      case 'reading':
        return { ...s, startedAt: shift(s.startedAt), falseStarts: shiftAll(s.falseStarts) };
      case 'open':
        return { ...s, openedAt: shift(s.openedAt), falseStarts: shiftAll(s.falseStarts), buzzes: buzzes(s.buzzes) };
      case 'answering':
        return { ...s, startedAt: shift(s.startedAt), buzzes: buzzes(s.buzzes) };
      case 'stake':
        return { ...s, turnStartedAt: shift(s.turnStartedAt) };
      default:
        return s;
    }
  };
  const phase = (p: Phase): Phase => {
    if (p.kind === 'question') return { ...p, step: step(p.step) };
    if (p.kind === 'final' && 'startedAt' in p.step) return { ...p, step: { ...p.step, startedAt: shift(p.step.startedAt) } };
    return p;
  };
  const { game } = state;
  return {
    ...state,
    pausedAt: null,
    phase: phase(state.phase),
    game: game && { ...game, roundStartedAt: game.roundStartedAt === null ? null : shift(game.roundStartedAt) },
  };
}

/** Действия игроков, которые ждут ведущего: на паузе отклоняются. Ставка и ответ финала проходят. */
export function blockedOnPause(action: Action): boolean {
  switch (action.type) {
    case 'buzz':
      return true;
    case 'giveSecret':
    case 'choosePrice':
    case 'stake':
    case 'removeTheme':
      return action.by !== undefined;
    default:
      return false;
  }
}
