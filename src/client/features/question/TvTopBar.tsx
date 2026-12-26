import { Lock } from 'lucide-react';
import type { BuzzView, PlayerPublic, TimerView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { formatClock } from '@/lib/clock';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { formatLag } from '@/lib/format';
import { playerHex } from '@/lib/player-colors';
import { PlayerAvatar } from '@/ui/player-avatar';

interface TvTopBarProps {
  /** «Раунд 1». */
  kicker: string;
  theme: string;
  price: number | null;
  /** Особый вопрос вместо цены: «Кот в мешке», «Аукцион · номинал 400». */
  badge?: React.ReactNode;
  /** Кнопки закрыты (чтение): замок справа. */
  lock?: boolean;
  timer?: TimerView | null;
  /** Кто отвечает: имя у таймера, таймер его цветом. */
  answerer?: PlayerPublic | undefined;
  /** Опоздавшие во время ответа: аватар и отставание от первого. */
  queue?: readonly BuzzView[];
  players: readonly PlayerPublic[];
}

/** Сколько опоздавших помещается в шапку рядом с темой; остальные — числом. */
const QUEUE_LIMIT = 4;

/** Верх общего экрана (TvTopBar): раунд · тема · цена, очередь нажатий, отвечающий, замок или таймер. */
export function TvTopBar({ kicker, theme, price, badge, lock = false, timer = null, answerer, queue = [], players }: TvTopBarProps) {
  const countdown = useCountdown(timer);
  return (
    <header className="relative flex shrink-0 items-center h-12 gap-5">
      <span className="shrink-0 font-title font-medium whitespace-nowrap text-haze text-[length:calc(var(--u)*24)]">{kicker}</span>
      <span aria-hidden="true" className="text-haze">·</span>
      <h1 className="min-w-0 truncate text-haze text-[length:calc(var(--u)*28)]">{theme}</h1>
      {price !== null && <span className="font-title font-bold text-[length:calc(var(--u)*28)]">{price}</span>}
      {badge && <span className="shrink-0 rounded-full bg-muted font-semibold px-5 py-1.5 text-[length:calc(var(--u)*24)]">{badge}</span>}
      {queue.length > 0 && (
        <ul aria-label={m.game_queue_aria()} className="ml-4 flex shrink-0 whitespace-nowrap items-center gap-3">
          {queue.slice(0, QUEUE_LIMIT).map((buzz, index) => {
            const player = players.find((p) => p.id === buzz.playerId);
            return (
              <li key={buzz.playerId} className={index > 0 ? 'ml-1.5 flex items-center gap-2' : 'flex items-center gap-2'}>
                {player && <PlayerAvatar name={player.name} color={player.color} className="size-10 text-[length:calc(var(--u)*16)]" />}
                <span className="sr-only">{player?.name ?? m.game_player_fallback()}</span>
                <span className="font-mono text-haze text-[length:calc(var(--u)*24)]">{formatLag(buzz.lagMs)}</span>
              </li>
            );
          })}
          {queue.length > QUEUE_LIMIT && <li className="font-mono text-haze text-[length:calc(var(--u)*24)]">+{queue.length - QUEUE_LIMIT}</li>}
        </ul>
      )}
      <span className="flex-1" />
      {lock && (
        <span className="inline-flex rounded-full bg-muted px-5 py-2.5">
          <Lock role="img" aria-label={m.game_buttons_closed()} className="text-haze size-7" />
        </span>
      )}
      {answerer && (
        <span className="flex max-w-[35%] shrink-0 items-center gap-3">
          <PlayerAvatar name={answerer.name} color={answerer.color} className="size-11 text-[length:calc(var(--u)*19)]" />
          <span className="truncate font-semibold text-[length:calc(var(--u)*30)]">{answerer.name}</span>
        </span>
      )}
      {countdown && (
        <span
          role="timer"
          aria-label={m.game_timer_aria()}
          className="font-mono font-semibold text-primary text-[length:calc(var(--u)*32)]"
          style={answerer ? { color: playerHex(answerer.color) } : undefined}
        >
          {formatClock(countdown.remainingMs)}
        </span>
      )}
    </header>
  );
}
