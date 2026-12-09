import { m } from '@/i18n';
import { useState } from 'react';
import { QrCode } from '@/features/qr/QrCode';
import { packStatsLine, resolveJoinUrl } from '@/lib/format';
import { useCallEffect } from '@/lib/hooks/use-call-effect';
import { call } from '@/lib/socket';
import type { ScreenView } from '../../../shared/game/index.ts';
import type { ScreenPackPreview } from '../../../shared/protocol/index.ts';
import { playerBg } from '@/lib/player-colors';
import { useGameStore } from '@/lib/store';
import type { ScreenSessionState } from '@/lib/hooks/use-screen-session';
import { cn } from '@/lib/utils';

function PackPreview({ pack, session }: { pack: NonNullable<ScreenView['pack']>; session: ScreenSessionState }) {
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
    <header className={cn(
      'relative isolate space-y-[clamp(.375rem,1.5dvh,1rem)]',
      preview?.logoUrl && 'overflow-hidden rounded-3xl bg-stage px-4 pt-[clamp(.75rem,14dvh,10rem)] pb-4 max-md:pt-3 [@media(max-height:600px)]:pt-3 lg:px-8',
    )}>
      {preview?.logoUrl && (
        <div aria-hidden="true" className="absolute inset-0 -z-10 m-0">
          <img src={preview.logoUrl} alt="" className="size-full object-cover" />
          <div className="absolute inset-0 bg-linear-to-b from-transparent via-ink/90 via-[43%] to-ink" />
        </div>
      )}
      <h1 className="line-clamp-2 font-title text-[clamp(1rem,4dvh,2.25rem)] font-semibold wrap-anywhere">{pack.name}</h1>
      {preview && (
        <>
          <p className="text-[clamp(.875rem,2.5dvh,1.5rem)] text-paper/80">
            {packStatsLine(preview)}
          </p>
          {preview.description && <p className="line-clamp-2 text-xl wrap-anywhere max-md:hidden [@media(max-height:600px)]:hidden">{preview.description}</p>}
          {preview.tags.length > 0 && <p className="line-clamp-2 text-lg wrap-anywhere max-md:hidden [@media(max-height:600px)]:hidden">{preview.tags.join(' · ')}</p>}
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-lg text-paper/80 max-md:hidden [@media(max-height:600px)]:hidden">
            {preview.authors.length > 0 && <p className="truncate">{preview.authors.length === 1 ? m.screen_author() : m.screen_authors()} · {preview.authors.join(', ')}</p>}
            {preview.difficulty !== undefined && <p>{m.screen_difficulty()} · {preview.difficulty}</p>}
          </div>
        </>
      )}
    </header>
  );
}

/**
 * Лобби на общем экране для просмотра с 3 метров.
 * Ссылку входа присылает сервер (`screen:joinUrl`); до её прихода фолбэк от адреса страницы,
 * кроме localhost.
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

  return (
    <main className="fixed inset-0 mx-auto grid max-w-[100rem] content-center items-start gap-[clamp(.5rem,3dvh,2rem)] overflow-hidden p-[clamp(.75rem,3dvh,2.5rem)] md:grid-cols-[min(46%,58dvh,43rem)_minmax(0,1fr)] lg:gap-12">
      <section aria-label={m.screen_join_aria()} className="mx-auto flex w-full flex-col gap-[clamp(.25rem,1.8dvh,1rem)]">
        {joinUrl && <QrCode value={joinUrl} label={m.screen_qr_label({ code })} className="w-[min(100%,34dvh)] self-center md:w-full max-md:[@media(max-height:550px)]:w-[min(100%,23dvh)]" />}
        <p className="text-center font-mono text-[clamp(1.75rem,min(5.5vw,10dvh),7rem)] leading-none font-bold tracking-wider">
          <span className="sr-only">{m.screen_room_code()}{' '}</span>{code}
        </p>
        {joinUrl && <p className="text-center text-[clamp(1rem,3.8dvh,1.875rem)] leading-tight font-semibold">{m.screen_scan()}</p>}
      </section>

      <div className="grid min-w-0 gap-[clamp(.375rem,2.5dvh,2rem)]">
        <section aria-label={m.screen_pack_aria()}>
          {view?.pack ? (
            <PackPreview key={view.pack.id} pack={view.pack} session={session} />
          ) : (
            <p className="text-[clamp(.875rem,2.5dvh,1.5rem)] text-paper/70">{m.screen_no_pack()}</p>
          )}
        </section>

        <section className="border-t border-white/15 pt-[clamp(.375rem,2.5dvh,2rem)]">
          <h2 className="flex items-baseline gap-3 text-[clamp(1rem,3dvh,1.875rem)] font-semibold">
            {m.screen_players()} <span className="font-mono text-paper/65">{view?.players.length ?? 0}</span>
          </h2>
          {view && view.players.length > 0 && (
            <ul className="mt-[clamp(.25rem,1.5dvh,1.25rem)] grid grid-cols-2 gap-[clamp(.25rem,1.3dvh,.75rem)] max-md:[@media(max-height:550px)]:grid-cols-4">
              {view.players.map((player) => (
                <li
                  key={player.id}
                  className={cn(
                    'flex min-w-0 flex-col justify-center rounded-2xl px-3 py-[clamp(.25rem,1.3dvh,1rem)] text-ink lg:px-5',
                    playerBg(player.color),
                    !player.connected && 'opacity-70',
                  )}
                >
                  <span className="truncate text-[clamp(.875rem,3dvh,1.875rem)] leading-tight font-bold">{player.name}</span>
                  {!player.connected && <span className="truncate text-[clamp(.75rem,1.5dvh,1rem)] font-semibold">{m.screen_disconnected()}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
