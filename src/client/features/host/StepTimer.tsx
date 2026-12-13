import type { TimerView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { isTimeUp } from '@/lib/seconds';
import { formatClock } from '@/lib/clock';

/**
 * Таймер шага: полоска и «0:05». Только для отображения, по истечении решает ведущий.
 * `color` — цвет полосы и цифр (цвет отвечающего), по умолчанию акцент.
 */
export function StepTimer({ timer, label, color }: { timer: TimerView; label: string; color?: string }) {
  const countdown = useCountdown(timer);
  if (!countdown) return null;
  const up = isTimeUp(countdown.remainingMs);
  return (
    <div className={color ? 'flex items-center gap-2.5' : 'flex items-center gap-2.5 text-primary'} style={color ? { color } : undefined}>
      <div aria-hidden="true" className="h-1.5 w-[220px] overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-current" style={{ width: `${countdown.fraction * 100}%` }} />
      </div>
      <span role="timer" aria-label={label} className={up ? 'shrink-0 text-sm font-semibold text-destructive' : 'shrink-0 font-mono text-sm'}>
        {up ? m.host_timer_up() : formatClock(countdown.remainingMs)}
      </span>
    </div>
  );
}
