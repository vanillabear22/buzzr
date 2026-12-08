import type { PlayerPublic } from '../../../shared/game/index.ts';
import { playerBg } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

/** Свой счёт крупно, остальные компактно. Поверх цвета игрока: текст ink, чипы ink с paper. */
export function ScoreStrip({ me, players }: { me: PlayerPublic; players: readonly PlayerPublic[] }) {
  const others = players.filter((player) => player.id !== me.id);
  return (
    <section aria-label="Счёт" className="flex flex-col gap-2">
      <p className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-base font-semibold">{me.name}</span>
        <span className="text-4xl leading-none font-black tabular-nums">{me.score}</span>
      </p>
      {others.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {others.map((player) => (
            <li key={player.id} className="flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-xs text-paper">
              <span aria-hidden="true" className={cn('size-2.5 rounded-full', playerBg(player.color))} />
              <span className="max-w-24 truncate">{player.name}</span>
              <span className="font-semibold tabular-nums">{player.score}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Таблица счёта на нейтральном фоне (зритель). */
export function ScoreList({ players }: { players: readonly PlayerPublic[] }) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return (
    <ul aria-label="Счёт" className="flex flex-col gap-2">
      {sorted.map((player) => (
        <li key={player.id} className="flex items-center gap-3 rounded-xl bg-stage px-4 py-3">
          <span aria-hidden="true" className={cn('size-3 shrink-0 rounded-full', playerBg(player.color))} />
          <span className="min-w-0 flex-1 truncate">{player.name}</span>
          <span className="font-bold tabular-nums">{player.score}</span>
        </li>
      ))}
    </ul>
  );
}
