import type { HostPhaseView, PlayerPublic } from '../../../shared/game/index.ts';

type Question = Extract<HostPhaseView, { kind: 'question' }>;
type Phase = Pick<Question, 'step' | 'auction' | 'secret' | 'chooserId' | 'questionType' | 'solo'>;

export function specialStatus(phase: Phase, players: readonly PlayerPublic[]) {
  const name = (id: string | null) => players.find(p => p.id === id)?.name ?? '';
  if (phase.step.kind === 'stake' && phase.auction) {
    const { turnId, bid } = phase.auction;
    return `Аукцион · ходит ${name(turnId)}${bid ? ` · ${name(bid.playerId)}: ${bid.amount}${bid.allIn ? ' (ва-банк)' : ''}` : ''}`;
  }
  if (phase.step.kind === 'secretGive') {
    const range = phase.secret?.range;
    const price = range ? ` · ${range.min}${range.min === range.max ? '' : '–' + range.max}` : '';
    return `Кот в мешке · ${name(phase.chooserId)} выбирает игрока${price}`;
  }
  if (phase.step.kind === 'secretPrice') return `Кот в мешке · ${name(phase.secret?.targetId ?? null)} выбирает цену`;
  if (phase.questionType === 'secretNoQuestion' && phase.solo) return `Кот без вопроса · ${name(phase.solo.playerId)} +${phase.solo.win}`;
  return '';
}
