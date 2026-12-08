import { describe, expect, it } from 'vitest';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { sortStandings } from '../../lib/ranking.ts';
import { formatScore } from './standings.ts';

const p = (id: string, score: number): PlayerPublic => ({ id, name: id, color: 0, score, connected: true });

describe('sortStandings', () => {
  it('сортирует по убыванию, равные делят место и сохраняют порядок', () => {
    const result = sortStandings([p('a', 100), p('b', 300), p('c', 100), p('d', -50)]);
    expect(result.map((s) => [s.player.id, s.rank])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2],
      ['d', 4],
    ]);
  });

  it('не меняет исходный массив', () => {
    const input = [p('a', 1), p('b', 2)];
    sortStandings(input);
    expect(input[0]?.id).toBe('a');
  });
});

describe('formatScore', () => {
  it('разряды и минус', () => {
    expect(formatScore(0)).toBe('0');
    expect(formatScore(1500)).toBe('1 500');
    expect(formatScore(-200)).toBe('−200');
    expect(formatScore(-1234567)).toBe('−1 234 567');
  });
});
