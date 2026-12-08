import { QrCode } from '@/features/qr/QrCode';
import { resolveJoinUrl } from '@/lib/format';
import type { ScreenView } from '../../../shared/game/index.ts';
import { playerBg } from '@/lib/player-colors';
import { useGameStore } from '@/lib/store';
import type { ScreenSessionState } from '@/lib/hooks/use-screen-session';
import { cn } from '@/lib/utils';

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
      <main className="flex min-h-screen items-center justify-center p-8">
        <p role="alert" className="text-3xl text-destructive">
          {session.message}
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-[108rem] grid-cols-1 content-center items-center gap-8 p-5 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16 lg:p-12">
      <section className="flex flex-col items-center gap-4 rounded-3xl bg-stage p-5 lg:gap-6 lg:p-8">
        {joinUrl ? (
          <>
            <QrCode value={joinUrl} label={`QR-код для входа в комнату ${code}`} className="w-full max-w-[28rem]" />
          </>
        ) : (
          <p className="max-w-md text-center text-3xl text-haze">Откройте экран по адресу из пульта, чтобы появился QR-код</p>
        )}
      </section>

      <section className="flex min-w-0 flex-col gap-8 lg:gap-12">
        <div>
          <p className="mb-2 text-xl text-haze lg:text-3xl">Код комнаты</p>
          <p className="font-mono text-[clamp(3rem,7.3vw,9rem)] leading-none font-bold tracking-[0.12em]">{code}</p>
          {joinUrl && (
            <p className="mt-4 text-lg text-haze lg:text-2xl">
              или откройте <span className="font-mono wrap-anywhere text-paper">{new URL(joinUrl).host}</span> и введите код
            </p>
          )}
        </div>

        <div>
          <h2 className="mb-4 text-xl text-haze lg:text-3xl">
            Игроки{view && view.players.length > 0 ? ` · ${view.players.length}` : ''}
            {view && view.spectatorCount > 0 ? ` · зрителей ${view.spectatorCount}` : ''}
          </h2>
          {!view || view.players.length === 0 ? (
            <p className="text-2xl font-semibold text-paper lg:text-4xl">Ждём игроков</p>
          ) : (
            <ul className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              {view.players.map((player) => (
                <li
                  key={player.id}
                  className={cn(
                    'flex min-w-0 flex-col rounded-xl px-3 py-2 text-lg font-semibold text-ink lg:px-4 lg:text-2xl',
                    playerBg(player.color),
                  )}
                >
                  <span className="min-w-0 truncate">{player.name}</span>
                  {!player.connected && <span className="text-sm font-medium">нет связи</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
