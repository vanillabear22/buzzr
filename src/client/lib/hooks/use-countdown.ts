import { useEffect, useState } from 'react';
import type { TimerView } from '../../../shared/game/index.ts';
import { useGameStore } from '../store.ts';

export interface Countdown {
  /** Осталось, мс (не меньше 0). */
  remainingMs: number;
  /** Доля оставшегося времени, 1 → 0. */
  fraction: number;
}

/** Сколько осталось по таймеру сервера на момент `localNow`. `offset` = serverNow − локальное время получения view. */
export function remaining(timer: TimerView, offset: number, localNow: number): Countdown {
  // на паузе (ведущий отключился) время стоит с `pausedAt`
  const now = localNow + offset;
  // старт бывает впереди: отсчёт ждёт, пока вопрос прочитают
  const elapsed = Math.max(0, (timer.pausedAt === null ? now : Math.min(now, timer.pausedAt)) - timer.startedAt);
  const remainingMs = Math.max(0, timer.durationMs - elapsed);
  const fraction = timer.durationMs > 0 ? remainingMs / timer.durationMs : 0;
  return { remainingMs, fraction };
}

/**
 * Обратный отсчёт по таймеру из view. Часы клиента и сервера не совпадают: сдвиг (`clockOffset`)
 * стор считает по `serverNow` в момент получения view. `null`, если таймера нет.
 */
export function useCountdown(timer: TimerView | null, intervalMs = 100): Countdown | null {
  const offset = useGameStore((s) => s.clockOffset);
  // таймер приходит новым объектом с каждым view, поэтому сравниваем по значению
  const key = timer ? `${timer.startedAt}:${timer.durationMs}:${timer.pausedAt}` : null;
  // время «замерзает», пока таймера нет; привязываем его к ключу, чтобы новый таймер не взял старое значение
  const [tick, setTick] = useState<{ key: string | null; localNow: number }>(() => ({ key, localNow: Date.now() }));

  useEffect(() => {
    if (key === null) return;
    const update = () => setTick({ key, localNow: Date.now() });
    const first = setTimeout(update, 0);
    const id = setInterval(update, intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [key, intervalMs]);

  if (!timer) return null;
  // до первого тика нового таймера считаем по времени его старта на сервере (остаток = длительность)
  if (tick.key !== key) return remaining(timer, offset, timer.startedAt - offset);
  return remaining(timer, offset, tick.localNow);
}
