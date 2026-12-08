import type { PlayerPublic } from '../../../shared/game/index.ts';
import { playerBg } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { formatScore } from './standings.ts';

/** Полоса игроков внизу общего экрана: цвет игрока, имя, счёт; отключённые приглушены, у выбирающего метка. */
export function Scoreboard({ players, chooserId, activeId }: { players: readonly PlayerPublic[]; chooserId: string | null; activeId?: string | null }) {
  if (players.length === 0) return null;
  return (
    <ul aria-label="Счёт игроков" className="flex gap-3 border-t border-border bg-stage px-6 py-4">
      {players.map((player) => (
        <li
          key={player.id}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-4 rounded-2xl bg-ink px-4 py-3',
            !player.connected && 'opacity-50',
            activeId === player.id && 'ring-4 ring-paper',
          )}
        >
          <span aria-hidden="true" className={cn('h-14 w-3 shrink-0 rounded-full', playerBg(player.color))} />
          <div className="min-w-0">
            <p className="flex items-center gap-2 truncate text-2xl font-semibold">
              <span className="truncate">{player.name}</span>
              {chooserId === player.id && (
                <span className="shrink-0 rounded-md bg-paper px-2 py-0.5 text-base font-bold text-ink">выбирает</span>
              )}
            </p>
            <p className={cn('text-4xl leading-tight font-black tabular-nums', player.score < 0 ? 'text-destructive' : 'text-paper')}>
              {formatScore(player.score)}
            </p>
            {!player.connected && <p className="sr-only">нет связи</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
