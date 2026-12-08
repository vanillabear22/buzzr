import type { TimerView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { isTimeUp } from '@/lib/seconds';
import { formatClock } from './clock.ts';

/** Сколько осталось до конца раунда. Только показ: конец раунда обрабатывает сервер. */
export function RoundTimer({ timer }: { timer: TimerView }) {
  const countdown = useCountdown(timer, 500);
  if (!countdown) return null;
  const up = isTimeUp(countdown.remainingMs);
  return (
    <p className="flex items-baseline gap-2 text-sm text-muted-foreground">
      <span>{up ? m.host_round_timer_up() : m.host_round_timer_label()}</span>
      {!up && (
        <span role="timer" aria-label={m.host_round_timer_label()} className="font-mono text-base tabular-nums text-foreground">
          {formatClock(countdown.remainingMs)}
        </span>
      )}
    </p>
  );
}
