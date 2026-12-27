import type { TimerView } from '../../../shared/game/index.ts';
import { formatClock } from '@/lib/clock';
import { useCountdown, type Countdown } from '@/lib/hooks/use-countdown';

/** Тонкая полоска оставшегося времени. Значение для скринридеров не дублируем: таймер есть и на общем экране. */
function TimerBar({ countdown }: { countdown: Countdown | null }) {
  if (!countdown) return null;
  return (
    <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-ink/20">
      <div
        className="timer-fill h-full rounded-full bg-ink"
        style={{ transform: `scaleX(${countdown.fraction})` }}
      />
    </div>
  );
}

/** Отсчёт шага на телефоне: полоска и «0:05». */
export function PhoneCountdown({ timer }: { timer: TimerView | null }) {
  const countdown = useCountdown(timer);
  if (!countdown) return null;
  return (
    <div className="flex w-full items-center gap-3">
      <div className="flex-1"><TimerBar countdown={countdown} /></div>
      <span className="font-mono text-[15px] font-semibold">{formatClock(countdown.remainingMs)}</span>
    </div>
  );
}
