import { describe, expect, it } from 'vitest';
import { gridColumns, placeOf, sortStandings } from './ranking.ts';

const p = (id: string, score: number) => ({ id, score });

describe('placeOf', () => {
  const players = [p('a', 100), p('b', 300), p('c', 100), p('d', -50)];

  it('совпадает с rank из sortStandings', () => {
    for (const { player, rank } of sortStandings(players)) expect(placeOf(players, player.id)).toBe(rank);
  });

  it('равный счёт — общее место, следующее пропускается', () => {
    expect(placeOf(players, 'b')).toBe(1);
    expect(placeOf(players, 'a')).toBe(2);
    expect(placeOf(players, 'c')).toBe(2);
    expect(placeOf(players, 'd')).toBe(4);
  });

  it('неизвестный игрок — последнее место', () => {
    expect(placeOf(players, 'x')).toBe(4);
    expect(placeOf([], 'x')).toBe(0);
  });
});

describe('sortStandings', () => {
  it('сортирует по убыванию, равные делят место и сохраняют порядок, исходный массив не меняется', () => {
    const input = [p('a', 100), p('b', 300), p('c', 100), p('d', -50)];
    expect(sortStandings(input).map((s) => [s.player.id, s.rank])).toEqual([['b', 1], ['a', 2], ['c', 2], ['d', 4]]);
    expect(input[0]?.id).toBe('a');
  });
});

describe('gridColumns', () => {
  it('до пяти в ряд, дальше два ряда', () => {
    expect([0, 1, 4, 5, 6, 7, 8].map(gridColumns)).toEqual([1, 1, 4, 5, 3, 4, 4]);
  });
});
