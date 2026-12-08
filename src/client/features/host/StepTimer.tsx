import type { TimerView } from '../../../shared/game/index.ts';
import { useCountdown } from '@/lib/hooks/use-countdown';

/** Таймер шага: цифры и полоска. Только для отображения, по истечении решает ведущий. */
export function StepTimer({ timer, label }: { timer: TimerView; label: string }) {
  const countdown = useCountdown(timer);
  if (!countdown) return null;
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      {countdown.remainingMs <= 0 ? (
        <span role="timer" aria-label={label} className="text-lg font-semibold text-destructive">
          Время вышло
        </span>
      ) : (
        <span role="timer" aria-label={label} className="inline-flex items-baseline gap-1.5">
          <span className="font-mono text-2xl tabular-nums">{Math.ceil(countdown.remainingMs / 1000)}</span>
          <span className="text-sm text-muted-foreground">с</span>
        </span>
      )}
      <div aria-hidden="true" className="h-1.5 w-32 overflow-hidden rounded-full bg-border">
        <div className="h-full bg-foreground" style={{ width: `${Math.round(countdown.fraction * 100)}%` }} />
      </div>
    </div>
  );
}
