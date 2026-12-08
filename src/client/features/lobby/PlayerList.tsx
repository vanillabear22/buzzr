import { m } from '@/i18n';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { cn } from '@/lib/utils';
import { PlayerDot } from '@/ui/player-dot';

interface PlayerListProps {
  players: readonly PlayerPublic[];
  /** Действие в конце строки, например кнопка удаления. */
  renderAction?: (player: PlayerPublic) => React.ReactNode;
}

/** Плотный список игроков для пульта. */
export function PlayerList({ players, renderAction }: PlayerListProps) {
  if (players.length === 0) {
    return <p className="text-sm text-muted-foreground">{m.game_players_empty()}</p>;
  }
  return (
    <ul className="divide-y divide-border">
      {players.map((player) => (
        <li key={player.id} className="flex items-center gap-3 py-2">
          <PlayerDot color={player.color} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{player.name}</span>
          <span
            title={player.connected ? m.game_connected() : m.game_disconnected()}
            className={cn(
              'inline-block size-2.5 shrink-0 rounded-full',
              player.connected ? 'bg-emerald-400' : 'border-2 border-destructive',
            )}
          >
            <span className="sr-only">{player.connected ? m.game_connected_sr() : m.game_disconnected_sr()}</span>
          </span>
          {renderAction?.(player)}
        </li>
      ))}
    </ul>
  );
}
