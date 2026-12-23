import { m } from '@/i18n';
import { Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { PLAYER_NAME_MAX_LENGTH } from '../../../shared/game/index.ts';
import { usePlayerSession } from '@/lib/hooks/use-player-session';
import { useGameStore } from '@/lib/store';
import { tokens } from '@/lib/token-store';
import { Button } from '@/ui/button';
import { PlayerDot } from '@/ui/player-dot';
import { CodeForm } from '@/features/lobby/CodeForm';
import { HomeLink, PhoneShell } from './PhoneShell';
import { PlayerGame } from './PlayerGame';
import { PlayerWaiting } from './PlayerWaiting';

/** Телефон: форма имени → ожидание в цвете игрока. Всю игровую логику ведёт сервер. */
export function PlayerRoom({ code }: { code: string }) {
  const { state, submitting, join, claimable, claim } = usePlayerSession(code);
  const navigate = useNavigate();
  const location = useLocation();
  const player = useGameStore((s) => (s.player?.code === code ? s.player : null));
  const [name, setName] = useState(() => tokens.getName() ?? '');

  const inRoom = state.status === 'player';
  useEffect(() => {
    // После входа адрес меняется на /play/:code, чтобы перезагрузка вела туда же.
    if (inRoom && location.pathname.startsWith('/join/')) void navigate(`/play/${code}`, { replace: true });
  }, [inRoom, location.pathname, code, navigate]);

  if (state.status === 'player') {
    if (!player) return <Connecting />;
    return player.phase.kind === 'lobby' ? <PlayerWaiting me={player.me} players={player.players} /> : <PlayerGame view={player} />;
  }
  if (state.status === 'connecting') return <Connecting />;
  if (state.status === 'claiming') return <Connecting label={m.play_claim_waiting()} />;
  if (state.status === 'closed') {
    return (
      <PhoneShell>
        <main className="flex flex-1 flex-col">
          <CodeForm
            variant="phone"
            invalid
            initialCode={code}
            alert={
              <div role="alert" className="flex flex-col gap-1.5">
                <h1 className="font-title text-2xl font-bold text-destructive">{m.play_room_closed()}</h1>
                <p className="text-[15px] leading-normal text-haze">{m.play_room_closed_hint()}</p>
              </div>
            }
            onSubmit={(next) => void navigate(`/join/${next}`)} />
        </main>
      </PhoneShell>
    );
  }
  if (state.status === 'full') {
    return (
      <PhoneShell code={code}>
        <main className="flex flex-1 flex-col justify-center gap-3.5">
          <span className="grid size-16 place-items-center rounded-full bg-muted">
            <Users aria-hidden="true" className="size-8" strokeWidth={1.8} />
          </span>
          <h1 className="font-title text-[28px] font-bold">{m.play_room_full_title()}</h1>
          <p className="text-[17px] leading-normal text-haze">{m.play_notice_room_full()}</p>
        </main>
        <HomeLink className="self-center p-4 text-base font-semibold" />
      </PhoneShell>
    );
  }
  if (state.status === 'error') {
    return (
      <PhoneShell>
        <main className="flex flex-1 items-center justify-center">
          <p role="alert" className="text-destructive">{state.message}</p>
        </main>
      </PhoneShell>
    );
  }

  const trimmed = name.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (trimmed) void join(trimmed);
  };

  return (
    <PhoneShell code={code}>
      <form onSubmit={submit} className="flex flex-1 flex-col gap-4">
        <div className="flex flex-1 flex-col justify-center gap-4">
          <label htmlFor="player-name" className="font-title text-[26px] font-bold">{m.play_name_label()}</label>
          <input
            id="player-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={PLAYER_NAME_MAX_LENGTH}
            autoComplete="nickname"
            autoFocus
            aria-describedby="player-name-hint"
            className="h-20 rounded-[28px] bg-stage px-7 text-[30px] font-medium outline-none focus-visible:ring-4 focus-visible:ring-primary"
          />
          {state.notice && <p role="alert" className="text-[15px] leading-normal">{state.notice}</p>}
          <p id="player-name-hint" className="text-[15px] leading-normal text-haze">{m.play_name_hint()}</p>
          {claimable.length > 0 && (
            <section aria-labelledby="claim-heading" className="flex flex-col gap-2">
              <h2 id="claim-heading" className="text-[15px] font-semibold text-haze">{m.play_claim_title()}</h2>
              <ul className="flex flex-col gap-2">
                {claimable.map((player) => (
                  <li key={player.id} className="flex items-center gap-3 rounded-2xl bg-stage px-4 py-2">
                    <PlayerDot color={player.color} decorative />
                    <span className="min-w-0 flex-1 truncate text-lg font-medium">{player.name}</span>
                    <Button type="button" variant="secondary" disabled={submitting} onClick={() => void claim(player.id)}>
                      {m.play_claim_me()}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <Button type="submit" size="phone" disabled={!trimmed || submitting}>
          {m.play_join()}
        </Button>
      </form>
    </PhoneShell>
  );
}

/** Phone-Connecting: дуга лаванды крутится, при reduced-motion стоит. */
function Connecting({ label = m.play_connecting() }: { label?: string }) {
  return (
    <PhoneShell>
      <main className="flex flex-1 flex-col items-center justify-center gap-[22px]" role="status">
        <svg aria-hidden="true" width="72" height="72" viewBox="0 0 48 48" fill="none" className="animate-spin motion-reduce:animate-none">
          <circle cx="24" cy="24" r="20" className="stroke-muted" strokeWidth="5" />
          <path d="M24 4a20 20 0 0 1 20 20" className="stroke-primary" strokeWidth="5" strokeLinecap="round" />
        </svg>
        <p className="text-[22px] font-medium">{label}</p>
      </main>
    </PhoneShell>
  );
}
