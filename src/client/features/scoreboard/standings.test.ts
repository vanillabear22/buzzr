import { describe, expect, it } from 'vitest';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { sortStandings } from '../../lib/ranking.ts';
import { podium, scoreboardColumns } from './standings.ts';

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

describe('podium', () => {
  it('победители — все с первым местом, остальные по порядку', () => {
    const standings = sortStandings([p('a', 100), p('b', 300), p('c', 300), p('d', 50)]);
    const { winners, rest } = podium(standings);
    expect(winners.map((s) => s.player.id)).toEqual(['b', 'c']);
    expect(rest.map((s) => s.player.id)).toEqual(['a', 'd']);
  });
});

describe('scoreboardColumns', () => {
  it('до пяти в ряд, дальше два ряда', () => {
    expect([0, 1, 4, 5, 6, 7, 8].map(scoreboardColumns)).toEqual([1, 1, 4, 5, 3, 4, 4]);
  });
});
