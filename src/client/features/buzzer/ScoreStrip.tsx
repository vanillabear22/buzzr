import { m } from '@/i18n';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { formatScore } from '@/lib/format';
import { sortStandings } from '@/lib/ranking';
import { PlayerDot } from '@/ui/player-dot';

/** Свой счёт крупно, остальные компактно. Поверх цвета игрока: текст ink, чипы ink с paper. */
export function ScoreStrip({ me, players }: { me: PlayerPublic; players: readonly PlayerPublic[] }) {
  const others = players.filter((player) => player.id !== me.id);
  return (
    <section aria-label={m.game_score_aria()} className="flex flex-col gap-2">
      <p className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-base font-semibold">{me.name}</span>
        <span className="text-4xl leading-none font-black tabular-nums">{formatScore(me.score)}</span>
      </p>
      {others.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {others.map((player) => (
            <li key={player.id} className="flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-xs text-paper">
              <PlayerDot decorative color={player.color} className="size-2.5" />
              <span className="max-w-24 truncate">{player.name}</span>
              <span className="font-semibold tabular-nums">{formatScore(player.score)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Таблица счёта на нейтральном фоне (зритель). */
export function ScoreList({ players }: { players: readonly PlayerPublic[] }) {
  return (
    <ul aria-label={m.game_score_aria()} className="flex flex-col gap-2">
      {sortStandings(players).map(({ player }) => (
        <li key={player.id} className="flex items-center gap-3 rounded-xl bg-stage px-4 py-3">
          <PlayerDot decorative color={player.color} />
          <span className="min-w-0 flex-1 truncate">{player.name}</span>
          <span className="font-bold tabular-nums">{formatScore(player.score)}</span>
        </li>
      ))}
    </ul>
  );
}
