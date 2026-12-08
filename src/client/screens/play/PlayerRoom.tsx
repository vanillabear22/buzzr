import { m } from '@/i18n';
import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { PLAYER_NAME_MAX_LENGTH } from '../../../shared/game/index.ts';
import { usePlayerSession } from '@/lib/hooks/use-player-session';
import { useGameStore } from '@/lib/store';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { Label } from '@/ui/label';
import { CodeForm } from '@/features/lobby/CodeForm';
import { PlayerGame } from './PlayerGame';
import { PlayerWaiting } from './PlayerWaiting';
import { SpectatorGame } from './SpectatorGame';

/** Телефон: форма имени → ожидание в цвете игрока. Всю игровую логику ведёт сервер. */
export function PlayerRoom({ code }: { code: string }) {
  const { state, submitting, join, joinAsSpectator } = usePlayerSession(code);
  const navigate = useNavigate();
  const location = useLocation();
  const player = useGameStore((s) => (s.player?.code === code ? s.player : null));
  const spectator = useGameStore((s) => (s.spectator?.code === code ? s.spectator : null));
  const [name, setName] = useState('');

  const inRoom = state.status === 'player' || state.status === 'spectator';
  useEffect(() => {
    // После входа адрес меняется на /play/:code, чтобы перезагрузка вела туда же.
    if (inRoom && location.pathname.startsWith('/join/')) void navigate(`/play/${code}`, { replace: true });
  }, [inRoom, location.pathname, code, navigate]);

  if (state.status === 'player') {
    if (!player) return <Loading />;
    return player.phase.kind === 'lobby' ? <PlayerWaiting me={player.me} players={player.players} /> : <PlayerGame view={player} />;
  }
  if (state.status === 'spectator') {
    return spectator ? <SpectatorGame view={spectator} /> : <Loading />;
  }
  if (state.status === 'connecting') return <Loading />;
  if (state.status === 'closed') {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
        <div className="text-center">
          <h1 className="text-2xl font-semibold">{m.play_room_closed()}</h1>
          <p role="status" className="mt-2 text-haze">
            {m.play_room_closed_hint()}
          </p>
        </div>
        <CodeForm submitLabel={m.play_continue()} onSubmit={(next) => void navigate(`/join/${next}`)} />
      </main>
    );
  }
  if (state.status === 'error') {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <p role="alert" className="text-destructive">
          {state.message}
        </p>
      </main>
    );
  }

  const trimmed = name.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (trimmed) void join(trimmed);
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <header>
        <p className="text-sm text-haze">{m.play_room_label()}</p>
        <p className="font-mono text-3xl font-semibold tracking-[0.3em]">{code}</p>
      </header>

      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="player-name">{m.play_name_label()}</Label>
          <Input
            id="player-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={PLAYER_NAME_MAX_LENGTH}
            autoComplete="nickname"
            autoFocus
            className="h-12 text-lg md:text-lg"
          />
        </div>
        {state.notice && (
          <p role="alert" className="text-sm text-paper">
            {state.notice}
          </p>
        )}
        <Button type="submit" disabled={!trimmed || submitting} aria-describedby="join-reason" className="h-12 text-base">
          {m.play_join()}
        </Button>
        {!trimmed && (
          <p id="join-reason" className="-mt-2 text-center text-sm text-haze">
            {m.play_name_hint()}
          </p>
        )}
        {state.roomFull && (
          <Button
            type="button"
            variant="outline"
            disabled={!trimmed || submitting}
            onClick={() => void joinAsSpectator(trimmed)}
            className="h-12 text-base"
          >
            {m.play_join_spectator()}
          </Button>
        )}
      </form>
    </main>
  );
}

function Loading() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <p className="text-haze" role="status">
        {m.play_connecting()}
      </p>
    </main>
  );
}
