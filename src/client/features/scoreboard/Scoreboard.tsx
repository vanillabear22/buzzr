import { m } from '@/i18n';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { formatDelta, formatScore } from '@/lib/format';
import { playerBg, playerHex } from '@/lib/player-colors';
import { gridColumns } from '@/lib/ranking';
import { cn } from '@/lib/utils';
import { FitBox } from '@/ui/fit-box';
import { OfflineMark } from '@/ui/offline-mark';
import { PlayerAvatar } from '@/ui/player-avatar';

const NO_DELTAS: ReadonlyMap<string, number> = new Map();

/**
 * Полоса игроков внизу общего экрана (TvScoreStrip): аватар, имя с отметкой под ним, дельта за вопрос и счёт.
 * Плитка того, чей ход, залита его цветом, следующего в очереди — обведена.
 */
export function Scoreboard({ players, chooserId, active, nextId = null, deltas = NO_DELTAS, hideScores = false }: {
  players: readonly PlayerPublic[];
  /** Ведущий скрыл счёт (TV-HiddenScore): остаются имена и отметки. */
  hideScores?: boolean;
  chooserId: string | null;
  /** От кого ждут действия сейчас. */
  active: { id: string | null; label: string } | null;
  /** Ответит, если отвечающий ошибётся. */
  nextId?: string | null;
  deltas?: ReadonlyMap<string, number>;
}) {
  if (players.length === 0) return null;
  return (
    <ul
      aria-label={m.game_scoreboard_aria()}
      style={{ gridTemplateColumns: `repeat(${gridColumns(players.length)}, minmax(0, 1fr))` }}
      className="grid shrink-0 gap-3.5"
    >
      {players.map((player) => {
        const isActive = active?.id === player.id;
        const isNext = nextId === player.id;
        const mark = isActive ? active.label
          : isNext ? m.game_status_next()
            : chooserId === player.id ? m.game_status_choosing() : null;
        const delta = deltas.get(player.id) ?? 0;
        return (
          <li
            key={player.id}
            style={isNext ? { boxShadow: `inset 0 0 0 3px ${playerHex(player.color)}` } : undefined}
            className={cn(
              'flex min-w-0 items-center h-[calc(var(--u)*84)] gap-3.5 rounded-[calc(var(--u)*28)] pr-7 pl-3',
              isActive ? cn(playerBg(player.color), 'text-ink') : 'bg-stage',
              !player.connected && 'opacity-70',
            )}
          >
            <PlayerAvatar
              name={player.name}
              color={player.color}
              inverted={isActive}
              off={!player.connected && !isActive}
              className="size-[calc(var(--u)*58)] text-[length:calc(var(--u)*24)]"
            />
            <span className="flex h-full min-w-0 flex-1 flex-col justify-center py-1.5 leading-tight">
              <FitBox maxHeight={mark ? 0.62 : 0.4} maxWidth={0.2} className="flex-1 leading-[1.1] font-medium">{player.name}</FitBox>
              {mark && <span className={cn('truncate text-[length:calc(var(--u)*20)]', isActive ? 'font-semibold' : isNext ? 'text-paper' : 'text-haze')}>{mark}</span>}
            </span>
            {!player.connected && <OfflineMark className={cn('size-[calc(var(--u)*30)]', !isActive && 'text-haze')} />}
            {!hideScores && (
              <span className="flex shrink-0 flex-col items-end font-mono leading-tight whitespace-nowrap">
                <span className="text-[length:calc(var(--u)*30)] font-semibold">{formatScore(player.score ?? 0)}</span>
                {delta !== 0 && <span className="text-[length:calc(var(--u)*20)]">{formatDelta(delta)}</span>}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
