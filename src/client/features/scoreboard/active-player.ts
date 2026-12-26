import { m } from '../../i18n/index.ts';
import type { ScreenPhaseView } from '../../../shared/game/index.ts';

/** От кого сейчас ждут действия и какого: его плитка на общем экране залита цветом и подписана. */
export function activePlayer(phase: ScreenPhaseView): { id: string | null; label: string } | null {
  if (phase.kind === 'board') return { id: phase.chooserId, label: m.common_choosing() };
  if (phase.kind === 'final') return { id: phase.removerId, label: m.game_status_turn() };
  if (phase.kind !== 'question') return null;
  switch (phase.step.kind) {
    case 'answering': return { id: phase.answeringId, label: m.common_answering().toLowerCase() };
    case 'secretGive': return { id: phase.chooserId, label: m.game_status_turn() };
    case 'secretPrice': return { id: phase.secret?.targetId ?? null, label: m.game_status_turn() };
    case 'stake': return { id: phase.auction?.turnId ?? null, label: m.game_status_turn() };
    default: return null;
  }
}
