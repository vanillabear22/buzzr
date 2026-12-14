import { afterEach, describe, expect, it, vi } from 'vitest';
import { stopWhenIdle } from './sea.ts';

describe('stopWhenIdle', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('останавливает сервер после минуты без подключений, но не раньше', () => {
    vi.useFakeTimers();
    let connections = 1;
    const stop = vi.fn();
    stopWhenIdle(() => connections, stop);

    vi.advanceTimersByTime(120_000);
    expect(stop).not.toHaveBeenCalled();

    connections = 0;
    vi.advanceTimersByTime(55_000);
    expect(stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(stop).toHaveBeenCalled();
  });
});
