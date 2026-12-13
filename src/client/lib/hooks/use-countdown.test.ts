import { describe, expect, it } from 'vitest';
import { remaining } from './use-countdown.ts';

describe('remaining', () => {
  const timer = { startedAt: 1000, durationMs: 7000, pausedAt: null };

  it('учитывает сдвиг часов сервера', () => {
    // сервер опережает клиента на 500 мс: локальные 2500 = серверные 3000
    expect(remaining(timer, 500, 2500)).toEqual({ remainingMs: 5000, fraction: 5000 / 7000 });
  });

  it('не уходит ниже нуля', () => {
    expect(remaining(timer, 0, 100_000)).toEqual({ remainingMs: 0, fraction: 0 });
  });

  it('нулевая длительность → fraction 0', () => {
    expect(remaining({ startedAt: 0, durationMs: 0, pausedAt: null }, 0, 0).fraction).toBe(0);
  });

  it('на паузе отсчёт стоит с момента паузы', () => {
    const paused = { ...timer, pausedAt: 3000 };
    expect(remaining(paused, 0, 2000).remainingMs).toBe(6000);
    expect(remaining(paused, 0, 50_000).remainingMs).toBe(5000);
  });
});
