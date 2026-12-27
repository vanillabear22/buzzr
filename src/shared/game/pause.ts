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
  const buzzes = (list: readonly { playerId: string; at: number }[]) => list.map((b) => ({ ...b, at: shift(b.at) }));

  const step = (s: Step): Step => {
    switch (s.kind) {
      case 'reading':
      case 'groupStake':
      case 'groupAnswer':
        return { ...s, startedAt: shift(s.startedAt) };
      case 'open':
        return { ...s, openedAt: shift(s.openedAt), buzzes: buzzes(s.buzzes) };
      case 'answering':
        return { ...s, startedAt: shift(s.startedAt), buzzes: buzzes(s.buzzes) };
      case 'stake':
        return { ...s, turnStartedAt: shift(s.turnStartedAt) };
      default:
        return s;
    }
  };
  // конец показа бывает и впереди: чтение, не законченное до паузы, продолжается после неё
  const shown = (m: number | null) => (m === null ? null : m + at - pausedAt);
  const phase = (p: Phase): Phase => {
    if (p.kind === 'question') return { ...p, shownAt: shown(p.shownAt), step: step(p.step) };
    if (p.kind === 'final' && 'startedAt' in p.step) return { ...p, shownAt: shown(p.shownAt), step: { ...p.step, startedAt: shift(p.step.startedAt) } };
    return p;
  };
  const { game } = state;
  return {
    ...state,
    pausedAt: null,
    stepAt: shift(state.stepAt),
    revealShownAt: shown(state.revealShownAt),
    phase: phase(state.phase),
    game: game && { ...game, roundStartedAt: game.roundStartedAt === null ? null : shift(game.roundStartedAt) },
  };
}

/** Действия игроков, которые ждут ведущего: на паузе отклоняются. Тайные ставки и письменные ответы проходят. */
export function blockedOnPause(action: Action): boolean {
  switch (action.type) {
    case 'buzz':
    case 'chooseOption':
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
