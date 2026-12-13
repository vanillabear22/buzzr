import { formatDelta, formatScore } from '../../lib/format.ts';

/** Итог ставки финала: «+1 500» за верный ответ, «−1 500» за неверный (ставка 0 — «−0» не бывает, но знак виден). */
export function stakeDelta(correct: boolean, stake: number): string {
  return correct ? formatDelta(stake) : `\u2212${formatScore(stake)}`;
}
