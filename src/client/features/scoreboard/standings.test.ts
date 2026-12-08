import { describe, expect, it } from 'vitest';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { sortStandings } from '../../lib/ranking.ts';
import { formatChange, formatDelta, formatScore, podium, scoreboardColumns, scoreChanges } from './standings.ts';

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

describe('formatDelta', () => {
  it('знак всегда виден', () => {
    expect(formatDelta(300)).toBe('+300');
    expect(formatDelta(-300)).toBe('−300');
    expect(formatDelta(1200)).toBe('+1 200');
  });
});

describe('scoreChanges', () => {
  it('итоги по порядку ответов, удалённых игроков пропускает', () => {
    const results = [
      { playerId: 'b', correct: false, delta: -200 },
      { playerId: 'gone', correct: false, delta: -200 },
      { playerId: 'a', correct: true, delta: 200 },
    ];
    const result = scoreChanges(results, [p('a', 100), p('b', 0)]);
    expect(result.map((c) => [c.player.id, c.delta])).toEqual([['b', -200], ['a', 200]]);
  });

  it('formatChange: нулевой штраф без «+0»', () => {
    expect(formatChange({ correct: false, delta: 0 })).toBe('неверно, без штрафа');
    expect(formatChange({ correct: false, delta: -200 })).toBe(formatDelta(-200));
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
