import { describe, expect, it } from 'vitest';
import { parseNumberSet } from './numberSet.ts';

describe('parseNumberSet', () => {
  it('одно число', () => {
    expect(parseNumberSet('100')).toEqual({ min: 100, max: 100, step: 0 });
    expect(parseNumberSet(' 0 ')).toEqual({ min: 0, max: 0, step: 0 });
  });

  it('диапазон без шага: step = max - min', () => {
    expect(parseNumberSet('[100;500]')).toEqual({ min: 100, max: 500, step: 400 });
  });

  it('диапазон с шагом', () => {
    expect(parseNumberSet('[100;500]/100')).toEqual({ min: 100, max: 500, step: 100 });
  });

  it.each(['', 'abc', '[1;2', '[5;1]', '-5', '[1;2]/', '[1;2]/x', '1.5', '[1,2]', '99999999999999999999'])(
    'невалидно: %j',
    (s) => {
      expect(parseNumberSet(s)).toBeNull();
    },
  );
});
