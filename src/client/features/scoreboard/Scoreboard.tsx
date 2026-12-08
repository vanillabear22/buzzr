import { m } from '@/i18n';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { formatScore } from '@/lib/format';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { PlayerDot } from '@/ui/player-dot';
import { scoreboardColumns } from './standings.ts';

/**
 * Полоса игроков внизу общего экрана. Карточка фиксированной высоты: имя сверху, ниже статус-бейдж слева
 * и счёт справа. Статус занимает ту же строку, что счёт, поэтому при смене выбирающего ничего не сдвигается.
 */
export function Scoreboard({ players, chooserId, activeId }: { players: readonly PlayerPublic[]; chooserId: string | null; activeId?: string | null }) {
  if (players.length === 0) return null;
  return (
    <ul
      aria-label={m.game_scoreboard_aria()}
      style={{ gridTemplateColumns: `repeat(${scoreboardColumns(players.length)}, minmax(0, 1fr))` }}
      className="grid gap-2 border-t border-border bg-stage p-2 lg:gap-3 lg:px-8 lg:py-4"
    >
      {players.map((player) => {
        const status = !player.connected ? m.game_disconnected_sr() : chooserId === player.id ? m.game_status_choosing() : null;
        return (
          <li
            key={player.id}
            className={cn(
              'flex h-18 min-w-0 items-stretch gap-3 rounded-xl bg-ink p-2 lg:h-28 lg:rounded-2xl lg:p-3',
              activeId === player.id && 'ring-2 ring-paper ring-inset',
              !player.connected && 'opacity-70',
            )}
          >
            <PlayerDot decorative color={player.color} className="size-auto w-1.5 lg:w-2" />
            <div className="flex min-w-0 flex-1 flex-col justify-between">
              <p title={player.name} className="truncate text-[clamp(1rem,1.5vw,1.75rem)] leading-tight font-semibold">{player.name}</p>
              <div className="flex items-end justify-between gap-2">
                <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold lg:text-sm', status ? 'bg-stage text-paper' : 'invisible')}>
                  {status ?? m.game_status_in_game()}
                </span>
                <p className={cn('min-w-0 font-title text-[clamp(1.5rem,2.6vw,3.125rem)] leading-none font-bold whitespace-nowrap tabular-nums', playerText(player.color))}>
                  {formatScore(player.score)}
                </p>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
