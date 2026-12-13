import { m } from '@/i18n';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { formatDelta, formatScore } from '@/lib/format';
import { playerBg } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';
import { scoreboardColumns } from './standings.ts';

const NO_DELTAS: ReadonlyMap<string, number> = new Map();

/**
 * Полоса игроков внизу общего экрана (TvScoreStrip): аватар, имя, отметка, дельта за вопрос и счёт.
 * Плитка отвечающего залита его цветом.
 */
export function Scoreboard({ players, chooserId, activeId, deltas = NO_DELTAS, hideScores = false }: {
  players: readonly PlayerPublic[];
  /** Ведущий скрыл счёт (TV-HiddenScore): остаются имена и отметки. */
  hideScores?: boolean;
  chooserId: string | null;
  activeId?: string | null;
  deltas?: ReadonlyMap<string, number>;
}) {
  if (players.length === 0) return null;
  return (
    <ul
      aria-label={m.game_scoreboard_aria()}
      style={{ gridTemplateColumns: `repeat(${scoreboardColumns(players.length)}, minmax(0, 1fr))` }}
      className="grid shrink-0 gap-2.5 lg:gap-3.5"
    >
      {players.map((player) => {
        const active = activeId === player.id;
        const mark = !player.connected ? m.game_disconnected_sr() : chooserId === player.id ? m.game_status_choosing() : null;
        const delta = deltas.get(player.id) ?? 0;
        return (
          <li
            key={player.id}
            className={cn(
              'flex h-14 min-w-0 items-center gap-2.5 rounded-[20px] pr-4 pl-2 lg:h-[84px] lg:gap-3.5 lg:rounded-[28px] lg:pr-7 lg:pl-3',
              active ? cn(playerBg(player.color), 'text-ink') : 'bg-stage',
              !player.connected && 'opacity-70',
            )}
          >
            <PlayerAvatar
              name={player.name}
              color={player.color}
              inverted={active}
              off={!player.connected}
              className="size-10 text-base lg:size-[58px] lg:text-2xl"
            />
            <span title={player.name} className="min-w-0 truncate text-[19px] font-medium lg:text-[28px]">{player.name}</span>
            {mark && <span className={cn('shrink-0 text-[13px] lg:text-lg', active ? 'text-ink' : 'text-haze')}>{mark}</span>}
            <span className="flex-1" />
            {!hideScores && delta !== 0 && <span className="shrink-0 font-mono text-[15px] lg:text-[22px]">{formatDelta(delta)}</span>}
            {!hideScores && <span className="shrink-0 font-mono text-xl font-semibold whitespace-nowrap lg:text-[30px]">{formatScore(player.score ?? 0)}</span>}
          </li>
        );
      })}
    </ul>
  );
}
