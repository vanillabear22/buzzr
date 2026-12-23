import { describe, expect, it } from 'vitest';
import { clockOffset, formatClock, formatSeconds } from './clock.ts';

describe('clockOffset', () => {
  it('учитывает половину RTT: ответ сервера шёл примерно RTT/2', () => {
    // отправили в 1000, ответ в 1100 (RTT 100), сервер ответил в 5050 → на момент получения у сервера 5100
    expect(clockOffset(5050, 1000, 1100)).toBe(4000);
    expect(clockOffset(5000, 1000, 1000)).toBe(4000);
  });
});

describe('formatClock', () => {
  it('форматирует мм:сс с округлением вверх', () => {
    expect(formatClock(3_600_000)).toBe('60:00');
    expect(formatClock(61_000)).toBe('1:01');
    expect(formatClock(59_001)).toBe('1:00');
    expect(formatClock(1)).toBe('0:01');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-5)).toBe('0:00');
  });
});

describe('formatSeconds', () => {
  it('округляет вниз до секунды', () => {
    expect(formatSeconds(59.9)).toBe('0:59');
    expect(formatSeconds(61)).toBe('1:01');
    expect(formatSeconds(0)).toBe('0:00');
  });
});
