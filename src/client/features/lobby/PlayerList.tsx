import { m } from '@/i18n';
import { WifiOff } from 'lucide-react';
import { MAX_PLAYERS, type PlayerPublic } from '../../../shared/game/index.ts';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';

interface PlayerListProps {
  players: readonly PlayerPublic[];
  /** Действие в конце строки (на пульте — удалить игрока). */
  renderAction?: (player: PlayerPublic) => React.ReactNode;
}

/** Игроки в лобби пульта (HostLobbyPlayers): «Игроки N / 8», строки с аватаром; отключённый — контур и иконка. */
export function PlayerList({ players, renderAction }: PlayerListProps) {
  return (
    <section aria-labelledby="lobby-players-heading" className="flex min-h-[200px] flex-1 flex-col gap-2.5 rounded-xl bg-stage p-5">
      <div className="flex items-center">
        <h2 id="lobby-players-heading" className="text-[13px] font-semibold text-haze">{m.host_lobby_players_title()}</h2>
        <span className="flex-1" />
        <span className="font-mono text-xs text-haze">{players.length} / {MAX_PLAYERS}</span>
      </div>
      {players.length === 0 ? (
        <p className="flex flex-1 items-center justify-center rounded-[10px] bg-bar p-5 text-center text-sm text-haze">
          {m.host_lobby_players_empty()}
        </p>
      ) : (
        <ul className="flex min-h-0 flex-col gap-1.5 overflow-y-auto">
          {players.map((player) => {
            const off = !player.connected;
            return (
              <li key={player.id} className="flex items-center gap-2.5 rounded-lg bg-bar px-2.5 py-1">
                <PlayerAvatar name={player.name} color={player.color} off={off} />
                <span className={cn('min-w-0 truncate py-1 font-medium', off && 'text-haze')}>{player.name}</span>
                <span className="flex-1" />
                {off && <WifiOff role="img" aria-label={m.host_lobby_player_off()} className="size-4 shrink-0 text-haze" />}
                {renderAction?.(player)}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
