import { useEffect, useState } from 'react';
import { QrCode } from '@/features/qr/QrCode';
import { plural, resolveJoinUrl } from '@/lib/format';
import { call } from '@/lib/socket';
import type { ScreenView } from '../../../shared/game/index.ts';
import type { ScreenPackPreview } from '../../../shared/protocol/index.ts';
import { playerBg } from '@/lib/player-colors';
import { useGameStore } from '@/lib/store';
import type { ScreenSessionState } from '@/lib/hooks/use-screen-session';
import { cn } from '@/lib/utils';

function PackPreview({ pack, session }: { pack: NonNullable<ScreenView['pack']>; session: ScreenSessionState }) {
  const [preview, setPreview] = useState<ScreenPackPreview | null>(null);
  useEffect(() => {
    if (session.status !== 'ready') return;
    let active = true;
    call('screen:packPreview', {}).then(({ preview }) => {
      if (active && preview?.id === pack.id) setPreview(preview);
    }).catch(() => { /* Название доступно из view даже без дополнительных сведений. */ });
    return () => { active = false; };
  }, [pack.id, session]);

  return (
    <header className={cn(
      'relative isolate space-y-4',
      preview?.logoUrl && 'overflow-hidden rounded-3xl bg-stage px-6 pt-28 pb-6 lg:px-8 lg:pt-40 lg:pb-8',
    )}>
      {preview?.logoUrl && (
        <div aria-hidden="true" className="absolute inset-0 -z-10 m-0">
          <img src={preview.logoUrl} alt="" className="size-full object-cover" />
          <div className="absolute inset-0 bg-linear-to-b from-transparent via-ink/90 via-[43%] to-ink" />
        </div>
      )}
      <h1 className="line-clamp-2 font-title text-2xl font-semibold wrap-anywhere lg:text-4xl">{pack.name}</h1>
      {preview && (
        <>
          <p className="text-lg text-paper/80 lg:text-2xl">
            {preview.rounds} {plural(preview.rounds, ['раунд', 'раунда', 'раундов'])} ·{' '}
            {preview.themes} {plural(preview.themes, ['тема', 'темы', 'тем'])} ·{' '}
            {preview.questions} {plural(preview.questions, ['вопрос', 'вопроса', 'вопросов'])}
          </p>
          {preview.description && <p className="line-clamp-2 text-xl wrap-anywhere">{preview.description}</p>}
          {preview.tags.length > 0 && <p className="line-clamp-2 text-lg wrap-anywhere">{preview.tags.join(' · ')}</p>}
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-lg text-paper/80">
            {preview.authors.length > 0 && <p className="truncate">{preview.authors.length === 1 ? 'Автор' : 'Авторы'} · {preview.authors.join(', ')}</p>}
            {preview.difficulty !== undefined && <p>Сложность · {preview.difficulty}</p>}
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
      <main className="flex min-h-screen items-center justify-center p-8">
        <p role="alert" className="text-3xl text-destructive">
          {session.message}
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-[100rem] content-center items-start gap-8 p-5 md:grid-cols-[min(46%,67dvh,43rem)_minmax(0,1fr)] md:gap-12 lg:gap-16 lg:p-10">
      <section aria-label="Вход в комнату" className="mx-auto flex w-full max-w-[min(100%,60dvh)] flex-col gap-4 md:max-w-none">
        {joinUrl && <QrCode value={joinUrl} label={`QR-код для входа в комнату ${code}`} />}
        <p className="text-center font-mono text-[clamp(3rem,5.5vw,7rem)] leading-none font-bold tracking-wider">
          <span className="sr-only">Код комнаты </span>{code}
        </p>
        {joinUrl && (
          <>
            <p className="text-center text-xl font-semibold lg:text-3xl">Сканируйте QR, чтобы играть</p>
            <p className="text-center text-base text-paper/80 lg:text-xl">
              Или откройте в браузере телефона:{' '}
              <span className="block font-mono font-semibold break-all text-paper">{joinUrl.replace(/^https?:\/\//, '')}</span>
            </p>
          </>
        )}
      </section>

      <div className="grid min-w-0 gap-6 lg:gap-9">
        <section aria-label="Пакет">
          {view?.pack ? (
            <PackPreview key={view.pack.id} pack={view.pack} session={session} />
          ) : (
            <p className="text-xl text-paper/70 lg:text-2xl">Пакет не выбран</p>
          )}
        </section>

        <section className="border-t border-white/15 pt-6 lg:pt-9">
          <h2 className="flex items-baseline gap-3 text-2xl font-semibold lg:text-3xl">
            Игроки <span className="font-mono text-paper/65">{view?.players.length ?? 0}</span>
          </h2>
          {view && view.players.length > 0 && (
            <ul className="mt-5 grid grid-cols-2 gap-3">
              {view.players.map((player) => (
                <li
                  key={player.id}
                  className={cn(
                    'flex min-w-0 flex-col justify-center rounded-2xl px-4 py-3 text-ink lg:px-5 lg:py-4',
                    playerBg(player.color),
                    !player.connected && 'opacity-70',
                  )}
                >
                  <span className="text-xl leading-tight font-bold wrap-anywhere lg:text-3xl">{player.name}</span>
                  {!player.connected && <span className="text-sm font-semibold lg:text-base">нет связи</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
