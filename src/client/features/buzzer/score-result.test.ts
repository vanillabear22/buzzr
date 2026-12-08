import { describe, expect, it } from 'vitest';
import { describeScoreResult, myResults } from './score-result.ts';

describe('describeScoreResult', () => {
  it('верный ответ — «Верно» с плюсом', () => {
    expect(describeScoreResult({ correct: true, delta: 300 })).toEqual({ kind: 'correct', text: 'Верно! +300' });
  });
  it('неверный — «Неверно» с минусом', () => {
    expect(describeScoreResult({ correct: false, delta: -300 })).toEqual({ kind: 'wrong', text: 'Неверно −300' });
  });
  it('крупные суммы с неразрывным пробелом', () => {
    expect(describeScoreResult({ correct: true, delta: 1500 }).text).toBe('Верно! +1 500');
    expect(describeScoreResult({ correct: false, delta: -1500 }).text).toBe('Неверно −1 500');
  });
  it('нулевой штраф — без «−0»', () => {
    expect(describeScoreResult({ correct: false, delta: 0 })).toEqual({ kind: 'wrong', text: 'Неверно, без штрафа' });
  });
});

describe('myResults', () => {
  it('только итоги этого игрока по порядку', () => {
    const results = [
      { playerId: 'a', correct: false, delta: -100 },
      { playerId: 'b', correct: true, delta: 100 },
    ];
    expect(myResults(results, 'b')).toEqual([{ playerId: 'b', correct: true, delta: 100 }]);
    expect(myResults(results, 'c')).toEqual([]);
  });
});
