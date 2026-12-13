import { m } from '@/i18n';
import { Volume2 } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { CodeForm } from '@/features/lobby/CodeForm';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { useScreenPlayback } from '@/features/question/use-media-playback';
import { useGameSounds } from '@/features/sound/use-game-sounds';
import { useScreenSession } from '@/lib/hooks/use-screen-session';
import { normalizeCode } from '@/lib/format';
import { useGameStore } from '@/lib/store';
import { Logo } from '@/ui/logo';
import { ScreenGame } from './ScreenGame';
import { ScreenLobby } from './ScreenLobby';

/** Вход на общий экран: логотип со ссылкой на главную и форма кода. */
function ScreenGate({ title, message, children }: { title: string; message?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="px-6 py-5 sm:px-8">
        <Link
          to="/"
          aria-label={m.screen_home_aria()}
          className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-paper"
        >
          <Logo />
        </Link>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6 pb-16">
        <h1 className="text-center text-3xl font-semibold lg:text-5xl">{title}</h1>
        {message && <p role="alert" className="max-w-2xl text-center text-xl text-haze lg:text-2xl">{message}</p>}
        {children}
      </main>
    </div>
  );
}

/** `/screen` без кода: ввод кода комнаты. */
export function ScreenEntry() {
  const navigate = useNavigate();
  return (
    <ScreenGate title={m.screen_title()}>
      <CodeForm submitLabel={m.screen_open()} onSubmit={(code) => void navigate(`/screen/${code}`)} />
    </ScreenGate>
  );
}

/** Комнаты с этим кодом нет (неверный код или сервер перезапускался). */
function ScreenClosed() {
  const navigate = useNavigate();
  return (
    <ScreenGate title={m.screen_not_found_title()} message={m.screen_not_found_message()}>
      <CodeForm submitLabel={m.screen_open()} onSubmit={(code) => void navigate(`/screen/${code}`)} />
    </ScreenGate>
  );
}

function SoundButton({ onEnable }: { onEnable: () => void }) {
  return (
    <button
      type="button"
      autoFocus
      onClick={onEnable}
      className="fixed top-3 right-3 z-40 flex items-center gap-2 rounded-xl bg-paper px-4 py-2 text-base font-bold text-ink focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-paper"
    >
      <Volume2 className="size-5" aria-hidden="true" />
      {m.game_sound_enable()}
    </button>
  );
}

/** Лобби до старта игры, дальше экран игры по `phase.kind`. Подключение к комнате одно на оба. */
function ScreenStage({ code }: { code: string }) {
  const session = useScreenSession(code);
  const stored = useGameStore((s) => s.screen);
  // После перезапуска сервера в store остаётся view пропавшей комнаты.
  const view = session.status !== 'closed' && stored?.code === code ? stored : null;
  const media = useScreenPlayback(view?.mediaContext ?? null, view?.phase.kind === 'question' ? view.phase.step.kind : null);
  const sounds = useGameSounds(view?.phase ?? null);
  if (session.status === 'closed') return <ScreenClosed />;

  const needsSound = (sounds.supported && !sounds.enabled) || Boolean(media.context && !media.soundOn);

  return (
    <>
      {view && view.phase.kind !== 'lobby'
        ? <ScreenGame view={view} phase={view.phase} media={media} />
        : <ScreenLobby code={code} session={session} view={view} />}
      {session.status === 'ready' && needsSound && (
        <SoundButton onEnable={() => {
          sounds.enable();
          media.enableSound();
        }} />
      )}
    </>
  );
}

/** `/screen/:code`: общий экран комнаты. */
export function ScreenRoute() {
  const { code } = useParams();
  if (!code) return <Navigate to="/screen" replace />;
  const normalizedCode = normalizeCode(code);
  return (
    <>
      <ConnectionBanner />
      <ScreenStage key={normalizedCode} code={normalizedCode} />
    </>
  );
}
