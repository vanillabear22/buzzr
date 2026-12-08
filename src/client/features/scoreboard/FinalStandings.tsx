import type { PlayerPublic, PlayerStats } from '../../../shared/game/index.ts';
import { playerBg } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { sortStandings } from '@/lib/ranking';
import { formatScore } from './standings.ts';

/** Итоговая таблица по убыванию счёта. */
export function FinalStandings({ players, stats }: { players: readonly PlayerPublic[]; stats: Record<string, PlayerStats> }) {
  const standings = sortStandings(players);
  return (
    <section className="flex w-full max-w-5xl flex-col gap-8">
      <h1 className="text-center text-7xl font-black">Игра окончена</h1>
      <ol className="flex flex-col gap-3">
        {standings.map(({ player, rank }) => {
          const s = stats[player.id];
          return (
            <li key={player.id} className={cn('flex items-center gap-6 rounded-3xl px-8 py-5 text-ink', playerBg(player.color), rank > 1 && 'opacity-90')}>
              <span className="w-16 text-5xl font-black tabular-nums">{rank}</span>
              <span className="min-w-0 flex-1 truncate text-5xl font-bold">{player.name}</span>
              {s && (
                <span className="text-2xl font-medium">
                  верно {s.correct} · неверно {s.wrong}
                </span>
              )}
              <span className="text-6xl font-black tabular-nums">{formatScore(player.score)}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
