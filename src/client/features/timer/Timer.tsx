import type { TimerView } from '../../../shared/game/index.ts';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { cn } from '@/lib/utils';
import { secondsLeft } from './seconds.ts';

/** Полоса времени и цифры (Martian Mono, если шрифт подключён, иначе моно по умолчанию). */
export function Timer({ timer, className }: { timer: TimerView; className?: string }) {
  const countdown = useCountdown(timer);
  if (!countdown) return null;
  const seconds = secondsLeft(countdown.remainingMs);
  const urgent = countdown.remainingMs <= 3000;
  return (
    <div className={cn('flex items-center gap-6', className)}>
      <div
        role="progressbar"
        aria-label="Оставшееся время"
        aria-valuemin={0}
        aria-valuemax={Math.round(timer.durationMs / 1000)}
        aria-valuenow={seconds}
        className="h-5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink/40"
      >
        <div
          className={cn('h-full origin-left rounded-full', urgent ? 'bg-destructive' : 'bg-current')}
          style={{ width: `${countdown.fraction * 100}%` }}
        />
      </div>
      <span className="w-[3ch] text-right font-mono text-6xl font-bold tabular-nums">{seconds}</span>
    </div>
  );
}
