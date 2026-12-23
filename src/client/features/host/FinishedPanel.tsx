import type { HostView, Player, PlayerStats } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { formatRating, formatScore } from '@/lib/format';
import { sortStandings } from '@/lib/ranking';
import { cn } from '@/lib/utils';
import { PlayerDot } from '@/ui/player-dot';
import { StarRating } from '@/ui/star-rating';

/** Итоги на пульте (Host-Game-End): места по счёту, верные и неверные ответы; первые места подсвечены; оценка пакета. */
export function FinishedPanel({ players, stats, rating, onRate, disabled }: {
  players: readonly Player[];
  stats: Record<string, PlayerStats>;
  rating: HostView['rating'];
  onRate: (stars: number) => void;
  disabled: boolean;
}) {
  return (
    <section aria-labelledby="host-results" className="flex shrink-0 flex-col gap-2 rounded-xl bg-stage p-6">
      <h2 id="host-results" role="status" className="mb-2 font-title text-[22px] font-bold">{m.host_finished_title()}</h2>
      <ol className="flex flex-col gap-2">
        {sortStandings(players).map(({ player, rank }) => {
          const own = stats[player.id];
          const first = rank === 1;
          return (
            <li
              key={player.id}
              className={cn('grid grid-cols-[48px_1fr_110px_120px_110px] items-center rounded-[10px] px-5 py-3.5', first ? 'bg-accent' : 'bg-bar')}
            >
              <span className={cn('font-title text-lg font-bold', first ? 'text-primary' : 'text-haze')}>{rank}</span>
              <span className="flex min-w-0 items-center gap-2.5 text-base font-semibold">
                <PlayerDot decorative color={player.color} className="size-2.5" />
                <span className="truncate">{player.name}</span>
              </span>
              <span className="text-[13px] text-haze">{m.host_finished_correct({ count: own?.correct ?? 0 })}</span>
              <span className="text-[13px] text-haze">{m.host_finished_wrong({ count: own?.wrong ?? 0 })}</span>
              <span className="text-right font-mono text-lg font-semibold">{formatScore(player.score)}</span>
            </li>
          );
        })}
      </ol>
      {rating && (
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <span className="text-[15px] font-semibold">{m.host_rating_label()}</span>
          <StarRating label={m.host_rating_label()} value={rating.mine} onChange={onRate} disabled={disabled} className="text-primary" />
          {rating.average !== null && (
            <span className="text-[13px] text-haze">{m.host_rating_summary({ count: rating.count, average: formatRating(rating.average) })}</span>
          )}
        </div>
      )}
    </section>
  );
}
