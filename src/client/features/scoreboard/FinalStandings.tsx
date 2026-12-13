import { m } from '@/i18n';
import type { PlayerPublic, PlayerStats } from '../../../shared/game/index.ts';
import { formatScore } from '@/lib/format';
import { playerBg } from '@/lib/player-colors';
import { sortStandings } from '@/lib/ranking';
import { cn } from '@/lib/utils';

/** Итоги (Screen-End): место и плашка в цвете игрока; первые места (при равенстве — все) крупнее. */
export function FinalStandings({ players, stats }: { players: readonly PlayerPublic[]; stats: Record<string, PlayerStats> }) {
  return (
    <section aria-labelledby="final-standings" className="flex min-h-0 flex-1 flex-col gap-4 lg:gap-8">
      <h1 id="final-standings" className="font-title text-4xl font-bold lg:text-[56px]">{m.game_results_title()}</h1>
      <ol className="flex min-h-0 flex-1 flex-col justify-center gap-3 lg:gap-[22px]">
        {sortStandings(players).map(({ player, rank }) => {
          const first = rank === 1;
          const own = stats[player.id];
          return (
            <li key={player.id} className={cn('flex min-h-0 shrink items-center gap-5 lg:gap-8', first ? 'h-28 lg:h-[170px]' : 'h-20 lg:h-[120px]')}>
              <span className={cn('w-14 shrink-0 font-title font-bold lg:w-[90px]', first ? 'text-5xl text-primary lg:text-[72px]' : 'text-3xl text-haze lg:text-5xl')}>
                {rank}
              </span>
              <div className={cn('flex h-full min-w-0 flex-1 items-center gap-5 rounded-3xl px-6 text-ink lg:gap-8 lg:rounded-[32px] lg:px-10', playerBg(player.color))}>
                <span className={cn('min-w-0 truncate font-title font-bold', first ? 'text-4xl lg:text-[64px]' : 'text-3xl lg:text-[44px]')}>{player.name}</span>
                <span className="flex-1" />
                {own && <span className="shrink-0 text-lg font-medium lg:text-2xl">{m.game_final_stats({ correct: own.correct, wrong: own.wrong })}</span>}
                <span className={cn('shrink-0 text-right font-mono font-semibold lg:min-w-[220px]', first ? 'text-4xl lg:text-[64px]' : 'text-3xl lg:text-[44px]')}>
                  {formatScore(player.score ?? 0)}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
