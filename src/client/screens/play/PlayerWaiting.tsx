import { m } from '@/i18n';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { playerBg, playerColorName } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { PlayerDot } from '@/ui/player-dot';

interface PlayerWaitingProps {
  me: PlayerPublic;
  players: readonly PlayerPublic[];
}

/** Ожидание начала игры: весь телефон окрашен в цвет игрока. Текст на цвете — ink. */
export function PlayerWaiting({ me, players }: PlayerWaitingProps) {
  return (
    <main className={cn('flex min-h-dvh flex-col gap-8 p-6 text-ink', playerBg(me.color))}>
      <header className="pt-6">
        <p className="text-sm font-medium">{m.play_playing_as()}</p>
        <h1 className="text-4xl leading-tight font-bold break-words">{me.name}</h1>
        <p className="mt-1 text-sm font-medium">{m.play_your_color({ color: playerColorName(me.color) })}</p>
      </header>

      <div className="flex flex-1 flex-col items-center justify-center text-center" role="status">
        <p className="text-2xl font-semibold">{m.play_waiting_start()}</p>
        <p className="mt-1 text-lg font-medium">{m.play_look_screen()}</p>
      </div>

      <section aria-label={m.play_players_aria()}>
        <h2 className="mb-2 text-sm font-medium">{m.play_in_room({ count: players.length })}</h2>
        <ul className="flex flex-wrap gap-2">
          {players.map((player) => (
            <li key={player.id} className="flex items-center gap-2 rounded-full bg-ink px-3 py-1.5 text-sm text-paper">
              <PlayerDot color={player.color} decorative />
              <span className="max-w-40 truncate">{player.name}</span>
              {player.id === me.id && <span className="font-semibold text-paper">{m.play_you()}</span>}
              {!player.connected && <span className="text-paper/80">{m.play_disconnected()}</span>}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
