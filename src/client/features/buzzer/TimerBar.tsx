import type { Countdown } from '@/lib/hooks/use-countdown';

/** Тонкая полоска оставшегося времени. Значение для скринридеров не дублируем: таймер есть и на общем экране. */
export function TimerBar({ countdown }: { countdown: Countdown | null }) {
  if (!countdown) return null;
  return (
    <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-ink/20">
      <div
        className="h-full origin-left rounded-full bg-ink transition-transform duration-100 ease-linear motion-reduce:transition-none"
        style={{ transform: `scaleX(${countdown.fraction})` }}
      />
    </div>
  );
}
