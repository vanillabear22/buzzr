import { describe, expect, it } from 'vitest';
import { isTimeUp, secondsLeft } from './seconds.ts';

describe('secondsLeft', () => {
  it('округляет вверх', () => {
    expect(secondsLeft(0)).toBe(0);
    expect(secondsLeft(1)).toBe(1);
    expect(secondsLeft(7000)).toBe(7);
    expect(secondsLeft(6100)).toBe(7);
  });
});

describe('isTimeUp', () => {
  it('true только на нуле и ниже', () => {
    expect(isTimeUp(0)).toBe(true);
    expect(isTimeUp(-5)).toBe(true);
    expect(isTimeUp(1)).toBe(false);
  });
});
