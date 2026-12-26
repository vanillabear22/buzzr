import { Ban, Check, Lock, Pause, Speech } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { FALSE_START_PENALTY_MS, type ButtonState, type PlayerPublic } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import type { Countdown } from '@/lib/hooks/use-countdown';
import { playerHex } from '@/lib/player-colors';
import { call } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';
import { describeButton } from './button-state.ts';
import { useFalseStart, type ShownButton } from './false-start.ts';

const FLASH_MS = 200;

interface BuzzButtonProps {
  state: ButtonState;
  /** Цвет игрока-владельца телефона: «Жми» и полоса на тёмной кнопке. */
  color: number;
  /** Кто сейчас отвечает (не я): его аватар на закрытой кнопке. */
  answerer?: PlayerPublic | undefined;
  /** Окно кнопки или время ответа: полоса сверху. */
  countdown: Countdown | null;
  /** `false` — ведущий отключился: кнопка неактивна (Phone-HostGone). */
  hostConnected?: boolean;
  /** Идёт чтение: нажатие сейчас — фальстарт. */
  reading: boolean;
}

/**
 * Главная кнопка телефона (Phone-*): нижняя половина экрана. Нажатие в `pointerdown`: на пол-клика быстрее,
 * чем `click`. Отказы решает сервер, штраф фальстарта считает сам телефон (`useFalseStart`).
 */
export function BuzzButton({ state: serverState, color, answerer, countdown, hostConnected = true, reading }: BuzzButtonProps) {
  const falseStart = useFalseStart(serverState, reading);
  const state = falseStart.shown;
  const spec = describeButton(state, hostConnected);
  const [flash, setFlash] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hex = playerHex(color);

  useEffect(() => () => clearTimeout(timer.current), []);

  const press = () => {
    if (!spec.canPress) return;
    falseStart.onPress();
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

  const dark = hostConnected && (state === 'open' || state === 'answering');
  const other = hostConnected && answerer && (state === 'closed' || state === 'pressed') ? answerer : undefined;
  const label = other
    ? (state === 'pressed' ? m.game_other_pressed_aria : m.game_other_closed_aria)({ name: other.name })
    : spec.label;

  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={!spec.canPress}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      style={{ WebkitTapHighlightColor: 'transparent', WebkitTouchCallout: 'none', ...(dark ? { color: hex } : {}) }}
      className={cn(
        'relative flex h-[50dvh] min-h-64 w-full shrink-0 touch-manipulation flex-col items-center justify-center gap-3.5 overflow-hidden rounded-t-[44px] select-none',
        'transition-[transform,background-color] duration-100 motion-reduce:transition-none',
        'focus-visible:outline-4 focus-visible:-outline-offset-8 focus-visible:outline-current',
        spec.canPress && 'active:scale-[0.99] motion-reduce:active:scale-100',
        dark ? 'bg-ink' : 'bg-ink/12 text-ink',
        flash && 'bg-paper text-ink',
      )}
    >
      {countdown && (
        <span aria-hidden="true" className={cn('absolute inset-x-0 top-0 z-10 h-2.5', dark ? 'bg-paper/15' : 'bg-ink/14')}>
          <span className={cn('timer-fill block h-full', dark ? 'bg-current' : 'bg-ink')} style={{ transform: `scaleX(${countdown.fraction})` }} />
        </span>
      )}
      {hostConnected ? <Face state={state} answerer={other} hex={hex} penaltyRunning={falseStart.running} /> : (
        <>
          <span aria-hidden="true" className="flex size-[120px] items-center justify-center rounded-full bg-ink/12">
            <Pause strokeWidth={2} className="size-14" />
          </span>
          <span aria-hidden="true" className="text-xl font-medium">{spec.label}</span>
        </>
      )}
    </button>
  );
}

function Face({ state, answerer, hex, penaltyRunning }: { state: ShownButton; answerer: PlayerPublic | undefined; hex: string; penaltyRunning: boolean }) {
  if (answerer) {
    return (
      <>
        <span aria-hidden="true" className="relative inline-flex">
          <PlayerAvatar name={answerer.name} color={answerer.color} className="size-[140px] text-[60px]" />
          <span className="absolute right-[-4px] bottom-0.5 flex size-11 items-center justify-center rounded-full bg-ink" style={{ color: hex }}>
            {state === 'pressed' ? <Check strokeWidth={3} className="size-6" /> : <Lock strokeWidth={2.2} className="size-[22px]" />}
          </span>
        </span>
        <span aria-hidden="true" className="text-xl font-medium">{answerer.name}</span>
      </>
    );
  }
  switch (state) {
    case 'open':
      return <span aria-hidden="true" className="font-title text-[88px] leading-none font-bold">{describeButton('open').label}</span>;
    case 'answering':
      return (
        <span aria-hidden="true" className="flex size-[172px] items-center justify-center rounded-full bg-current/14">
          <Speech strokeWidth={1.8} className="size-[88px]" />
        </span>
      );
    case 'penalty':
      return <PenaltyRing key={String(penaltyRunning)} hex={hex} running={penaltyRunning} />; // key: отсчёт с момента открытия кнопок
    case 'excluded':
      return <Ban aria-hidden="true" strokeWidth={1.6} className="size-[120px]" />;
    case 'pressed':
      return <Check aria-hidden="true" strokeWidth={2.6} className="size-[88px]" />;
    case 'closed':
      return <Lock aria-hidden="true" strokeWidth={1.8} className="size-[88px]" />;
  }
}

/** Штраф за фальстарт: во время чтения кольцо полное, после открытия кнопок убывает с момента монтирования. */
function PenaltyRing({ hex, running }: { hex: string; running: boolean }) {
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running]);
  const left = running ? Math.max(0, FALSE_START_PENALTY_MS - (now - started)) : FALSE_START_PENALTY_MS;
  const percent = (left / FALSE_START_PENALTY_MS) * 100;
  const seconds = Math.ceil(left / 1000);
  return (
    <span
      role="img"
      aria-label={m.game_penalty_aria({ seconds: Math.ceil(FALSE_START_PENALTY_MS / 1000) })}
      className="flex size-44 items-center justify-center rounded-full"
      style={{ background: `conic-gradient(#17142a 0 ${percent}%, rgb(23 20 42 / 0.16) ${percent}% 100%)` }}
    >
      <span
        className="flex size-40 flex-col items-center justify-center gap-1.5 rounded-full"
        style={{ background: `color-mix(in srgb, ${hex} 88%, #17142a)` }}
      >
        <Lock aria-hidden="true" strokeWidth={1.8} className="size-14" />
        <span aria-hidden="true" className="font-mono text-[22px] font-semibold">{m.game_penalty_seconds({ seconds })}</span>
      </span>
    </span>
  );
}
