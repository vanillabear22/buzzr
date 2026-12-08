import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { ButtonState } from '../../../shared/game/index.ts';
import type { Countdown } from '@/lib/hooks/use-countdown';
import { secondsLeft } from '@/lib/seconds';
import { call } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { describeButton, type ButtonVariant } from './button-state.ts';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  idle: 'border-ink/30 bg-ink/15 text-ink',
  ready: 'border-ink bg-ink text-paper shadow-[0_0_0_6px_rgb(0_0_0/0.12)]',
  penalty: 'border-dashed border-ink bg-transparent text-ink',
  pressed: 'border-ink bg-paper text-ink',
  active: 'border-ink bg-ink text-paper',
  out: 'border-dashed border-ink/40 bg-ink/10 text-ink',
};

const FLASH_MS = 200;

interface BuzzButtonProps {
  state: ButtonState;
  /** Пояснение под подписью, например кто отвечает. */
  hint?: string | undefined;
  /** Таймер ответа: показывается секундами на кнопке при `answering`. */
  countdown: Countdown | null;
}

/** Нажатие в `pointerdown`: на пол-клика быстрее, чем `click`. Фальстарт и отказы решает сервер, их состояние придёт во view. */
export function BuzzButton({ state, hint, countdown }: BuzzButtonProps) {
  const spec = describeButton(state);
  const [flash, setFlash] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const press = () => {
    if (!spec.canPress) return;
    // Мгновенный отклик до ответа сервера; на iOS вибрации нет, остаётся только он.
    setFlash(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFlash(false), FLASH_MS);
    if ('vibrate' in navigator) navigator.vibrate(40);
    call('player:buzz', {}).catch(() => undefined);
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    press();
  };

  // pointerdown клавиатуру не покрывает: пробел и Enter нажимают так же.
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      event.preventDefault();
      press();
    }
  };

  const showSeconds = state === 'answering' && countdown;
  const looks = flash && spec.canPress ? VARIANT_CLASSES.pressed : VARIANT_CLASSES[spec.variant];

  return (
    <button
      type="button"
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className={cn(
        'flex min-h-48 w-full flex-1 touch-manipulation flex-col items-center justify-center gap-2 rounded-3xl border-4 p-4 text-center select-none',
        'transition-[transform,background-color] duration-100 motion-reduce:transition-none',
        'focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-ink',
        spec.canPress && 'active:scale-[0.98] motion-reduce:active:scale-100',
        looks,
      )}
      style={{ WebkitTapHighlightColor: 'transparent', WebkitTouchCallout: 'none' }}
    >
      <span className={cn('leading-none font-black', state === 'open' ? 'text-7xl' : 'text-5xl')}>{spec.label}</span>
      {showSeconds && (
        <span className="font-mono text-4xl font-semibold tabular-nums" aria-hidden="true">
          {secondsLeft(countdown.remainingMs)}
        </span>
      )}
      {hint && <span className="text-base font-medium">{hint}</span>}
    </button>
  );
}
