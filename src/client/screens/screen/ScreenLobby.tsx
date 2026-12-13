import { m } from '@/i18n';
import { WifiOff } from 'lucide-react';
import { useState } from 'react';
import { QrCode } from '@/features/qr/QrCode';
import { packStatsLine, resolveJoinUrl } from '@/lib/format';
import { useCallEffect } from '@/lib/hooks/use-call-effect';
import { call } from '@/lib/socket';
import { MAX_PLAYERS, type PlayerPublic, type ScreenView } from '../../../shared/game/index.ts';
import type { ScreenPackPreview } from '../../../shared/protocol/index.ts';
import { playerBg } from '@/lib/player-colors';
import { useGameStore } from '@/lib/store';
import type { ScreenSessionState } from '@/lib/hooks/use-screen-session';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';

function PackTitle({ pack, session }: { pack: NonNullable<ScreenView['pack']>; session: ScreenSessionState }) {
  const [preview, setPreview] = useState<ScreenPackPreview | null>(null);
  useCallEffect(
    () => (session.status === 'ready' ? call('screen:packPreview', {}) : null),
    {
      onResult: ({ preview }) => { if (preview?.id === pack.id) setPreview(preview); },
      onError: () => { /* Название доступно из view даже без дополнительных сведений. */ },
    },
    [pack.id, session],
  );

  return (
    <>
      <h1 className="line-clamp-2 font-title text-[length:calc(var(--u)*72)] leading-[1.05] font-bold wrap-anywhere">{pack.name}</h1>
      {preview && <p className="text-[length:calc(var(--u)*26)] text-haze">{packStatsLine(preview)}</p>}
    </>
  );
}

function PlayerTile({ player }: { player: PlayerPublic }) {
  const off = !player.connected;
  return (
    <li
      className={cn(
        'flex min-w-0 items-center gap-[calc(var(--u)*14)] rounded-[calc(var(--u)*28)] pr-[calc(var(--u)*20)] pl-[calc(var(--u)*14)]',
        off ? 'bg-stage' : cn(playerBg(player.color), 'text-ink'),
      )}
    >
      <PlayerAvatar
        name={player.name}
        color={player.color}
        off={off}
        inverted={!off}
        className={cn('size-[calc(var(--u)*52)] text-[length:calc(var(--u)*22)]', off && 'border-[length:calc(var(--u)*3)]')}
      />
      <span className={cn('truncate font-title text-[length:calc(var(--u)*30)] font-bold', off && 'text-haze')}>{player.name}</span>
      {off && (
        <>
          <span className="flex-1" />
          <WifiOff role="img" aria-label={m.screen_disconnected()} className="size-[calc(var(--u)*30)] shrink-0 text-haze" />
        </>
      )}
    </li>
  );
}

/**
 * Лобби на общем экране (Screen-Lobby), координаты макета 1920×1080 в единицах `--u`.
 * Ссылку входа присылает сервер (`screen:joinUrl`); до её прихода фолбэк от адреса страницы, кроме localhost.
 */
export function ScreenLobby({ code, session, view }: { code: string; session: ScreenSessionState; view: ScreenView | null }) {
  const serverUrl = useGameStore((s) => s.joinUrl);
  const joinUrl = resolveJoinUrl(serverUrl, window.location, code);

  if (session.status === 'error') {
    return (
      <main className="fixed inset-0 flex items-center justify-center overflow-hidden p-8">
        <p role="alert" className="text-3xl text-destructive">
          {session.message}
        </p>
      </main>
    );
  }

  const players = view?.players ?? [];
  const empty = Math.max(0, MAX_PLAYERS - players.length);

  return (
    <main className="fixed inset-0 flex overflow-hidden px-[calc(var(--u)*64)] py-[calc(var(--u)*48)] [--u:min(calc(100vw/1920),calc(100dvh/1080))]">
      <div aria-hidden="true" className="bg-glow absolute top-[calc(var(--u)*-300)] left-[calc(var(--u)*360)] h-[calc(var(--u)*900)] w-[calc(var(--u)*1200)]" />
      <div className="relative flex min-h-0 flex-1 gap-[calc(var(--u)*64)]">
        <section aria-label={m.screen_join_aria()} className="flex w-[calc(var(--u)*640)] shrink-0 flex-col items-center justify-center gap-[calc(var(--u)*32)]">
          {joinUrl && (
            <div className="rounded-[calc(var(--u)*40)] bg-paper p-[calc(var(--u)*32)]">
              <QrCode value={joinUrl} label={m.screen_qr_label({ code })} className="size-[calc(var(--u)*440)] rounded-none" />
            </div>
          )}
          <p className="font-mono text-[length:calc(var(--u)*120)] leading-none font-semibold tracking-[0.12em]">
            <span className="sr-only">{m.screen_room_code()}{' '}</span>{code}
          </p>
          {joinUrl && <p className="text-[length:calc(var(--u)*30)] text-haze">{m.screen_scan()}</p>}
        </section>

        <div className="flex min-w-0 flex-1 flex-col justify-center gap-[calc(var(--u)*40)]">
          <section aria-label={m.screen_pack_aria()} className="flex flex-col gap-[calc(var(--u)*14)]">
            {view?.pack ? (
              <>
                <p className="text-[length:calc(var(--u)*24)] text-haze">{m.screen_today()}</p>
                <PackTitle key={view.pack.id} pack={view.pack} session={session} />
              </>
            ) : (
              <p className="text-[length:calc(var(--u)*26)] text-haze">{m.screen_no_pack()}</p>
            )}
          </section>

          <ul aria-label={m.screen_players()} className="grid auto-rows-[calc(var(--u)*120)] grid-cols-4 gap-[calc(var(--u)*18)]">
            {players.map((player) => <PlayerTile key={player.id} player={player} />)}
            {Array.from({ length: empty }, (_, i) => (
              <li key={`empty-${i}`} aria-hidden="true" className="rounded-[calc(var(--u)*28)] bg-bar" />
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}
