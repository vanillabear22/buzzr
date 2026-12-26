import { m } from '@/i18n';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import { PhoneScoreList } from '@/features/scoreboard/PhoneScoreList';
import { playerBg, playerColorName } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

interface PlayerWaitingProps {
  me: PlayerPublic;
  players: readonly PlayerPublic[];
  busy: boolean;
  onLeave: () => void;
}

/** Ожидание начала игры (Phone-Lobby): весь телефон окрашен в цвет игрока, текст — ink. */
export function PlayerWaiting({ me, players, busy, onLeave }: PlayerWaitingProps) {
  return (
    <main className={cn('flex min-h-dvh flex-col gap-4 p-5 text-ink', playerBg(me.color))}>
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col gap-4">
        <button type="button" disabled={busy} onClick={onLeave}
          className="-mt-2 -mr-2 h-11 self-end rounded-full px-4 text-sm font-medium opacity-85 outline-none focus-visible:ring-4 focus-visible:ring-ink">
          {m.play_leave()}
        </button>
        <div role="status" className="flex flex-1 flex-col justify-center gap-3 px-1.5">
          <p className="text-base font-medium">{m.play_in_game({ color: playerColorName(me.color) })}</p>
          <h1 className="font-title text-[72px] leading-none font-bold break-words">{me.name}</h1>
          <p className="text-xl leading-snug">{m.play_waiting_start()}</p>
        </div>
        <PhoneScoreList
          header={m.play_in_room({ count: players.length })}
          rows={players.map((player) => ({ player }))}
          meId={me.id}
        />
      </div>
    </main>
  );
}
