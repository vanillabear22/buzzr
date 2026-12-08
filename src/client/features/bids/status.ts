import type { HostPhaseView, PlayerPublic } from '../../../shared/game/index.ts';
import { formatDelta, formatScore } from '../../lib/format.ts';
import { m } from '../../i18n/index.ts';

/** Итог ставки финала: «+1 500» за верный ответ, «−1 500» за неверный (ставка 0 — «−0» не бывает, но знак виден). */
export function stakeDelta(correct: boolean, stake: number): string {
  return correct ? formatDelta(stake) : `\u2212${formatScore(stake)}`;
}

type Question = Extract<HostPhaseView, { kind: 'question' }>;
type Phase = Pick<Question, 'step' | 'auction' | 'secret' | 'chooserId' | 'questionType' | 'solo'>;

export function specialStatus(phase: Phase, players: readonly PlayerPublic[]) {
  const name = (id: string | null) => players.find(p => p.id === id)?.name ?? '';
  if (phase.step.kind === 'stake' && phase.auction) {
    const { turnId, bid } = phase.auction;
    if (!bid) return m.game_auction_turn({ turn: name(turnId) });
    const params = { turn: name(turnId), bidder: name(bid.playerId), amount: formatScore(bid.amount) };
    return bid.allIn ? m.game_auction_bid_all_in(params) : m.game_auction_bid(params);
  }
  if (phase.step.kind === 'secretGive') {
    const range = phase.secret?.range;
    const price = range ? ` · ${formatScore(range.min)}${range.min === range.max ? '' : '–' + formatScore(range.max)}` : '';
    return m.game_secret_give({ name: name(phase.chooserId), price });
  }
  if (phase.step.kind === 'secretPrice') return m.game_secret_price({ name: name(phase.secret?.targetId ?? null) });
  if (phase.questionType === 'secretNoQuestion' && phase.solo) return m.game_secret_solo({ name: name(phase.solo.playerId), win: formatDelta(phase.solo.win) });
  return '';
}
