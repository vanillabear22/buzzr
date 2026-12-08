import { m } from '@/i18n';
import type { PlayerPublic, PlayerStats } from '../../../shared/game/index.ts';
import { formatScore } from '@/lib/format';
import { playerBg } from '@/lib/player-colors';
import { sortStandings } from '@/lib/ranking';
import { cn } from '@/lib/utils';
import { PlayerDot } from '@/ui/player-dot';
import { podium } from './standings.ts';

function StatsLine({ stats, className }: { stats: PlayerStats | undefined; className?: string }) {
  if (!stats) return null;
  return (
    <span className={className}>
      {m.game_final_stats({ correct: stats.correct, wrong: stats.wrong })}
    </span>
  );
}

/** Итоги: победитель (или победители при равенстве) крупно в центре, остальные ниже в две колонки. */
export function FinalStandings({ players, stats }: { players: readonly PlayerPublic[]; stats: Record<string, PlayerStats> }) {
  const { winners, rest } = podium(sortStandings(players));
  return (
    <section className="m-auto flex w-full max-w-7xl flex-col items-center gap-6 lg:gap-10">
      <h1 className="text-center font-title text-3xl font-black lg:text-5xl">{m.game_final_over()}</h1>

      <ul
        aria-label={winners.length > 1 ? m.game_winners() : m.game_winner()}
        className="flex w-full flex-wrap justify-center gap-4 lg:gap-6"
      >
        {winners.map(({ player }) => (
          <li
            key={player.id}
            className={cn(
              'flex min-w-0 max-w-full flex-1 basis-[28rem] flex-col items-center gap-2 rounded-3xl px-6 py-6 text-center text-ink lg:gap-3 lg:px-10 lg:py-9',
              playerBg(player.color),
            )}
          >
            <span className="text-2xl font-semibold lg:text-3xl">{winners.length > 1 ? m.game_winners_first() : m.game_winner()}</span>
            <span className="max-w-full text-[clamp(2.5rem,6vw,6.5rem)] leading-none font-black text-balance wrap-anywhere">{player.name}</span>
            <span className="font-title text-[clamp(2.5rem,5vw,5.5rem)] leading-none font-black tabular-nums">{formatScore(player.score)}</span>
            <StatsLine stats={stats[player.id]} className="text-xl font-medium lg:text-2xl" />
          </li>
        ))}
      </ul>

      {rest.length > 0 && (
        <ol className="grid w-full grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
          {rest.map(({ player, rank }) => (
            <li key={player.id} className="flex min-w-0 items-center gap-4 rounded-2xl bg-stage px-5 py-3 lg:gap-6 lg:px-7 lg:py-4">
              <span className="w-10 shrink-0 font-title text-2xl font-black text-haze tabular-nums lg:text-4xl">{rank}</span>
              <PlayerDot decorative color={player.color} className="size-auto h-10 w-2" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-2xl leading-tight font-bold wrap-anywhere lg:text-3xl">{player.name}</span>
                <StatsLine stats={stats[player.id]} className="text-base text-haze lg:text-lg" />
              </span>
              <span className="shrink-0 font-title text-3xl font-black tabular-nums lg:text-4xl">{formatScore(player.score)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
