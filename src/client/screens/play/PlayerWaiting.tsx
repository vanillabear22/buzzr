import type { PlayerPublic } from '../../../shared/game/index.ts';
import { playerBg, playerColorName } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

interface PlayerWaitingProps {
  me: PlayerPublic;
  players: readonly PlayerPublic[];
}

/** Ожидание начала игры: весь телефон окрашен в цвет игрока. Текст на цвете — ink. */
export function PlayerWaiting({ me, players }: PlayerWaitingProps) {
  return (
    <main className={cn('flex min-h-dvh flex-col gap-8 p-6 text-ink', playerBg(me.color))}>
      <header className="pt-6">
        <p className="text-sm font-medium">Вы играете как</p>
        <h1 className="text-4xl leading-tight font-bold break-words">{me.name}</h1>
        <p className="mt-1 text-sm font-medium">Ваш цвет: {playerColorName(me.color)}</p>
      </header>

      <p className="text-2xl font-semibold" role="status">
        Ждём начала игры
      </p>

      <section aria-label="Игроки в комнате" className="mt-auto">
        <h2 className="mb-2 text-sm font-medium">В комнате: {players.length}</h2>
        <ul className="flex flex-wrap gap-2">
          {players.map((player) => (
            <li key={player.id} className="flex items-center gap-2 rounded-full bg-ink px-3 py-1.5 text-sm text-paper">
              <span aria-hidden="true" className={cn('size-3 rounded-full', playerBg(player.color))} />
              <span className="max-w-40 truncate">{player.name}</span>
              {player.id === me.id && <span className="text-haze">(вы)</span>}
              {!player.connected && <span className="text-haze">нет связи</span>}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
