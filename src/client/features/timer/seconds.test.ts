import { describe, expect, it } from 'vitest';
import { secondsLeft } from './seconds.ts';

describe('secondsLeft', () => {
  it('округляет вверх', () => {
    expect(secondsLeft(0)).toBe(0);
    expect(secondsLeft(1)).toBe(1);
    expect(secondsLeft(7000)).toBe(7);
    expect(secondsLeft(6100)).toBe(7);
  });
});
