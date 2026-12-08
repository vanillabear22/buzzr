import type { PlayerPublic } from '../../../shared/game/index.ts';
import { playerBg, playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { formatScore, scoreboardColumns } from './standings.ts';

/**
 * Полоса игроков внизу общего экрана. Карточка фиксированной высоты: имя сверху, ниже статус-бейдж слева
 * и счёт справа. Статус занимает ту же строку, что счёт, поэтому при смене выбирающего ничего не сдвигается.
 */
export function Scoreboard({ players, chooserId, activeId }: { players: readonly PlayerPublic[]; chooserId: string | null; activeId?: string | null }) {
  if (players.length === 0) return null;
  return (
    <ul
      aria-label="Счёт игроков"
      style={{ gridTemplateColumns: `repeat(${scoreboardColumns(players.length)}, minmax(0, 1fr))` }}
      className="grid gap-2 border-t border-border bg-stage p-2 lg:gap-3 lg:px-8 lg:py-4"
    >
      {players.map((player) => {
        const status = !player.connected ? 'нет связи' : chooserId === player.id ? 'выбирает' : null;
        return (
          <li
            key={player.id}
            className={cn(
              'flex h-18 min-w-0 items-stretch gap-3 rounded-xl bg-ink p-2 lg:h-28 lg:rounded-2xl lg:p-3',
              activeId === player.id && 'ring-2 ring-paper ring-inset',
              !player.connected && 'opacity-70',
            )}
          >
            <span aria-hidden="true" className={cn('w-1.5 shrink-0 rounded-full lg:w-2', playerBg(player.color))} />
            <div className="flex min-w-0 flex-1 flex-col justify-between">
              <p title={player.name} className="truncate text-[clamp(1rem,1.5vw,1.75rem)] leading-tight font-semibold">{player.name}</p>
              <div className="flex items-end justify-between gap-2">
                <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold lg:text-sm', status ? 'bg-stage text-paper' : 'invisible')}>
                  {status ?? 'в игре'}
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
