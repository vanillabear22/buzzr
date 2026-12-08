import { QrCode } from '@/features/qr/QrCode';
import { resolveJoinUrl } from '@/lib/format';
import { useScreenSession } from '@/lib/hooks/use-screen-session';
import { playerBg } from '@/lib/player-colors';
import { useGameStore } from '@/lib/store';
import { cn } from '@/lib/utils';

/**
 * Лобби на общем экране для просмотра с 3 метров.
 * Ссылку входа присылает сервер (`screen:joinUrl`); до её прихода фолбэк от адреса страницы,
 * кроме localhost.
 */
export function ScreenLobby({ code }: { code: string }) {
  const session = useScreenSession(code);
  const stored = useGameStore((s) => s.screen);
  const view = stored?.code === code ? stored : null;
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
    <main className="grid min-h-screen grid-cols-1 items-center gap-12 p-12 lg:grid-cols-[auto_1fr]">
      <section className="flex flex-col items-center gap-6">
        {joinUrl ? (
          <>
            <QrCode value={joinUrl} label={`QR-код для входа в комнату ${code}`} className="w-[28rem] max-w-full" />
            <p className="text-2xl text-haze">Наведите камеру телефона</p>
          </>
        ) : (
          <p className="max-w-md text-center text-3xl text-haze">Откройте экран по адресу из пульта, чтобы появился QR-код</p>
        )}
      </section>

      <section className="flex flex-col gap-10">
        <div>
          <p className="text-3xl text-haze">Код комнаты</p>
          <p className="font-mono text-[9rem] leading-none font-bold tracking-[0.15em]">{code}</p>
          {joinUrl && (
            <p className="mt-4 text-3xl text-haze">
              или откройте <span className="font-mono text-paper">{new URL(joinUrl).host}</span> и введите код
            </p>
          )}
        </div>

        <div>
          <h2 className="mb-4 text-3xl text-haze">
            Игроки{view && view.players.length > 0 ? ` · ${view.players.length}` : ''}
            {view && view.spectatorCount > 0 ? ` · зрителей ${view.spectatorCount}` : ''}
          </h2>
          {!view || view.players.length === 0 ? (
            <p className="text-4xl text-paper">Ждём игроков</p>
          ) : (
            <ul className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              {view.players.map((player) => (
                <li
                  key={player.id}
                  className={cn(
                    'flex items-center gap-3 rounded-2xl px-5 py-4 text-3xl font-semibold text-ink',
                    playerBg(player.color),
                    !player.connected && 'opacity-50',
                  )}
                >
                  <span className="min-w-0 truncate">{player.name}</span>
                  {!player.connected && <span className="text-base font-medium">нет связи</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
