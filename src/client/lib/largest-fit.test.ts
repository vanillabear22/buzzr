import { describe, expect, it } from 'vitest';
import { largestFit } from './largest-fit.ts';

describe('largestFit', () => {
  it.each([10, 11, 37, 99, 100])('находит границу %i', (limit) => {
    expect(largestFit(10, 100, (size) => size <= limit)).toBe(limit);
  });

  it('null, если не помещается и меньшее', () => {
    expect(largestFit(10, 100, () => false)).toBeNull();
  });

  it('максимум меньше минимума — берёт минимум', () => {
    expect(largestFit(10, 5, () => true)).toBe(10);
  });
});
