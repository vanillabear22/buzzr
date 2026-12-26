import { m } from '@/i18n';
import type { PlayerPublic, PlayerStats } from '../../../shared/game/index.ts';
import { formatScore } from '@/lib/format';
import { playerBg } from '@/lib/player-colors';
import { sortStandings } from '@/lib/ranking';
import { cn } from '@/lib/utils';

/** Итоги (Screen-End): место и плашка в цвете игрока; первые места (при равенстве — все) крупнее. */
export function FinalStandings({ players, stats }: { players: readonly PlayerPublic[]; stats: Record<string, PlayerStats> }) {
  return (
    <section aria-labelledby="final-standings" className="flex min-h-0 flex-1 flex-col gap-8">
      <h1 id="final-standings" className="font-title font-bold text-[length:calc(var(--u)*56)]">{m.game_results_title()}</h1>
      <ol className="flex min-h-0 flex-1 flex-col justify-center gap-[calc(var(--u)*22)]">
        {sortStandings(players).map(({ player, rank }) => {
          const first = rank === 1;
          const own = stats[player.id];
          return (
            <li key={player.id} className={cn('flex min-h-0 shrink items-center gap-8', first ? 'h-[calc(var(--u)*170)]' : 'h-[calc(var(--u)*120)]')}>
              <span className={cn('shrink-0 font-title font-bold w-[calc(var(--u)*90)]', first ? 'text-primary text-[length:calc(var(--u)*72)]' : 'text-haze text-[length:calc(var(--u)*48)]')}>
                {rank}
              </span>
              <div className={cn('flex h-full min-w-0 flex-1 items-center text-ink gap-8 rounded-[calc(var(--u)*32)] px-10', playerBg(player.color))}>
                <span className={cn('min-w-0 truncate font-title font-bold', first ? 'text-[length:calc(var(--u)*64)]' : 'text-[length:calc(var(--u)*44)]')}>{player.name}</span>
                <span className="flex-1" />
                {own && <span className="shrink-0 font-medium text-[length:calc(var(--u)*24)]">{m.game_final_stats({ correct: own.correct, wrong: own.wrong })}</span>}
                <span className={cn('shrink-0 text-right font-mono font-semibold min-w-[calc(var(--u)*220)]', first ? 'text-[length:calc(var(--u)*64)]' : 'text-[length:calc(var(--u)*44)]')}>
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
