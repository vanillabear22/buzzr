import { m } from '@/i18n';
import type { TimerView } from '../../../shared/game/index.ts';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { cn } from '@/lib/utils';
import { isTimeUp, secondsLeft } from '@/lib/seconds';

/** Полоса времени и секунды до её окончания. */
export function Timer({ timer, className }: { timer: TimerView; className?: string }) {
  const countdown = useCountdown(timer);
  if (!countdown) return null;
  const seconds = secondsLeft(countdown.remainingMs);
  const timeUp = isTimeUp(countdown.remainingMs);
  const urgent = countdown.remainingMs <= 3000;
  return (
    <div className={cn('flex items-center gap-3 lg:gap-6', className)}>
      <div
        role="progressbar"
        aria-label={m.game_timer_aria()}
        aria-valuemin={0}
        aria-valuemax={Math.round(timer.durationMs / 1000)}
        aria-valuenow={seconds}
        className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-current/25 lg:h-5"
      >
        <div
          className={cn(
            'h-full rounded-full',
            urgent ? 'bg-[var(--timer-alert,var(--color-destructive))]' : 'bg-current',
          )}
          style={{ width: `${countdown.fraction * 100}%` }}
        />
      </div>
      {timeUp ? (
        <span className="shrink-0 text-right text-2xl font-bold lg:text-4xl">{m.game_time_up()}</span>
      ) : (
        <span className={cn('w-[3ch] text-right font-mono text-3xl tabular-nums lg:text-5xl', urgent ? 'font-bold' : 'font-medium')}>{seconds}</span>
      )}
    </div>
  );
}
