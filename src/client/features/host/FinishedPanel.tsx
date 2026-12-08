import type { PlayerPublic, PlayerStats } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { playerText } from '@/lib/player-colors';
import { formatScore } from '@/lib/format';
import { sortStandings } from '@/lib/ranking';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/ui/card';
import { PlayerDot } from '@/ui/player-dot';

/** Итоги: места по счёту и число верных и неверных ответов. */
export function FinishedPanel({ players, stats }: { players: readonly PlayerPublic[]; stats: Record<string, PlayerStats> }) {
  const ranked = sortStandings(players);
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle role="status" className="text-base">
          {m.host_finished_title()}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4">
        <ol className="divide-y divide-border">
          {ranked.map(({ player, rank }) => {
            const own = stats[player.id];
            return (
              <li key={player.id} className="flex items-center gap-3 py-2">
                <span className="w-5 text-right font-mono text-sm tabular-nums text-muted-foreground">{rank}</span>
                <PlayerDot color={player.color} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{player.name}</span>
                <span className="text-xs text-muted-foreground">
                  {m.host_finished_stats({ correct: own?.correct ?? 0, wrong: own?.wrong ?? 0 })}
                </span>
                <span className={cn('w-20 text-right font-mono text-base font-semibold tabular-nums', playerText(player.color))}>
                  {formatScore(player.score)}
                </span>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
