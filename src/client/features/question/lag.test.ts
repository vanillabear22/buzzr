import { describe, expect, it } from 'vitest';
import { formatLag } from './lag.ts';

describe('formatLag', () => {
  it('запятая и два знака', () => {
    expect(formatLag(120)).toBe('+0,12 с');
    expect(formatLag(0)).toBe('+0,00 с');
    expect(formatLag(1534)).toBe('+1,53 с');
  });

  it('отрицательное значение не показывается', () => {
    expect(formatLag(-5)).toBe('+0,00 с');
  });
});
