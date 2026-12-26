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

/** Верх общего экрана (TvTopBar): раунд · тема · цена, очередь нажатий, отвечающий, замок или таймер. */
export function TvTopBar({ kicker, theme, price, badge, lock = false, timer = null, answerer, queue = [], players }: TvTopBarProps) {
  const countdown = useCountdown(timer);
  return (
    <header className="relative flex h-[30px] shrink-0 items-center gap-3 lg:h-12 lg:gap-5">
      <span className="font-title text-sm font-medium text-haze lg:text-2xl">{kicker}</span>
      <span aria-hidden="true" className="text-haze">·</span>
      <h1 className="min-w-0 truncate text-base text-haze lg:text-[28px]">{theme}</h1>
      {price !== null && <span className="font-title text-base font-bold lg:text-[28px]">{price}</span>}
      {badge && <span className="shrink-0 rounded-full bg-muted px-3 py-1 text-sm font-semibold lg:px-5 lg:py-1.5 lg:text-2xl">{badge}</span>}
      {queue.length > 0 && (
        <ul aria-label={m.game_queue_aria()} className="ml-4 flex items-center gap-2 lg:gap-3">
          {queue.map((buzz, index) => {
            const player = players.find((p) => p.id === buzz.playerId);
            return (
              <li key={buzz.playerId} className={index > 0 ? 'ml-1.5 flex items-center gap-2' : 'flex items-center gap-2'}>
                {player && <PlayerAvatar name={player.name} color={player.color} className="lg:size-10 lg:text-base" />}
                <span className="sr-only">{player?.name ?? m.game_player_fallback()}</span>
                <span className="font-mono text-sm text-haze lg:text-2xl">{formatLag(buzz.lagMs)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <span className="flex-1" />
      {lock && (
        <span className="inline-flex rounded-full bg-muted px-3 py-1.5 lg:px-5 lg:py-2.5">
          <Lock role="img" aria-label={m.game_buttons_closed()} className="size-[18px] text-haze lg:size-7" />
        </span>
      )}
      {answerer && (
        <span className="flex max-w-[35%] shrink-0 items-center gap-2 lg:gap-3">
          <PlayerAvatar name={answerer.name} color={answerer.color} className="lg:size-11 lg:text-[19px]" />
          <span className="truncate text-base font-semibold lg:text-[30px]">{answerer.name}</span>
        </span>
      )}
      {countdown && (
        <span
          role="timer"
          aria-label={m.game_timer_aria()}
          className="font-mono text-lg font-semibold text-primary lg:text-[32px]"
          style={answerer ? { color: playerHex(answerer.color) } : undefined}
        >
          {formatClock(countdown.remainingMs)}
        </span>
      )}
    </header>
  );
}
