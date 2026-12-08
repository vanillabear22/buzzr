import { describe, expect, it } from 'vitest';
import { placeOf, sortStandings } from './ranking.ts';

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
