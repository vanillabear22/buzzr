import type { PlayerPublic } from '../../../shared/game/index.ts';
import { playerBg, playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { formatScore } from './standings.ts';

/** Полоса игроков внизу общего экрана: цвет игрока, имя, счёт; отключённые приглушены, у выбирающего метка. */
export function Scoreboard({ players, chooserId, activeId }: { players: readonly PlayerPublic[]; chooserId: string | null; activeId?: string | null }) {
  if (players.length === 0) return null;
  return (
    <ul aria-label="Счёт игроков" className="flex max-h-[35dvh] flex-wrap gap-2 overflow-auto border-t border-border bg-stage p-3 xl:flex-nowrap xl:gap-3 xl:px-8 xl:py-4">
      {players.map((player) => (
        <li
          key={player.id}
          className={cn(
            'flex min-w-0 flex-[1_1_40%] items-center gap-2 rounded-xl bg-ink p-2.5 sm:flex-[1_1_20%] xl:flex-1 xl:gap-3 xl:rounded-2xl xl:p-4',
            activeId === player.id && 'ring-2 ring-paper ring-inset',
          )}
        >
          <span aria-hidden="true" className={cn('h-10 w-1.5 shrink-0 rounded-full xl:h-12 xl:w-2', playerBg(player.color))} />
          <div className="min-w-0">
            <p title={player.name} className="truncate text-base font-semibold xl:text-xl">{player.name}</p>
            <p className={cn('font-title text-[clamp(1rem,1.7vw,2rem)] leading-tight font-bold wrap-anywhere tabular-nums', playerText(player.color))}>
              {formatScore(player.score)}
            </p>
            {!player.connected && <p className="text-xs text-haze xl:text-sm">нет связи</p>}
            {chooserId === player.id && <p className="text-xs text-haze xl:text-sm">выбирает</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
