import { m } from '@/i18n';
import { VolumeX } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { CodeForm } from '@/features/lobby/CodeForm';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { HostGoneOverlay } from '@/features/lobby/HostGone';
import { useScreenPlayback } from '@/features/question/use-media-playback';
import { useGameSounds } from '@/features/sound/use-game-sounds';
import { useScreenSession } from '@/lib/hooks/use-screen-session';
import { normalizeCode } from '@/lib/format';
import { useGameStore } from '@/lib/store';
import { Logo } from '@/ui/logo';
import { ScreenGame } from './ScreenGame';
import { ScreenLobby } from './ScreenLobby';

/** Вход на общий экран (Screen-Code): «Buzzr» со ссылкой на главную, по центру форма кода. */
function ScreenGate({ error, initialCode }: { error?: 'closed' | 'forbidden'; initialCode?: string }) {
  const navigate = useNavigate();
  return (
    <div className="relative flex min-h-dvh flex-col gap-8 overflow-hidden px-16 py-12">
      <div aria-hidden="true" className="bg-glow absolute -top-[300px] left-[360px] h-[900px] w-[1200px]" />
      <Link
        to="/"
        aria-label={m.screen_home_aria()}
        className="relative self-start rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-paper"
      >
        <Logo className="text-[28px]" />
      </Link>
      <main className="relative flex flex-1 flex-col items-center justify-center gap-10">
        <h1 className="sr-only">{m.screen_title()}</h1>
        <CodeForm
          variant="tv"
          invalid={Boolean(error)}
          initialCode={initialCode}
          hint={m.screen_code_hint()}
          alert={error && (
            <div role="alert" className="flex flex-col items-center gap-2.5 text-center">
              <p className="font-title text-[40px] font-bold text-destructive">
                {error === 'forbidden' ? m.screen_key_title() : m.screen_not_found_title()}
              </p>
              <p className="text-[26px] text-haze">{error === 'forbidden' ? m.screen_key_message() : m.screen_not_found_message()}</p>
            </div>
          )}
          onSubmit={(code) => void navigate(`/screen/${code}`)}
        />
      </main>
    </div>
  );
}

/** `/screen` без кода: ввод кода комнаты. */
export function ScreenEntry() {
  return <ScreenGate />;
}

function SoundButton({ onEnable }: { onEnable: () => void }) {
  return (
    <button
      type="button"
      autoFocus
      onClick={onEnable}
      className="fixed top-6 right-8 z-40 flex h-12 items-center gap-2.5 rounded-full bg-primary px-5 text-[17px] font-semibold text-ink focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-paper lg:top-12 lg:right-16"
    >
      <VolumeX className="size-5" aria-hidden="true" />
      {m.game_sound_enable()}
    </button>
  );
}

/** Лобби до старта игры, дальше экран игры по `phase.kind`. Подключение к комнате одно на оба. */
function ScreenStage({ code, screenKey }: { code: string; screenKey: string }) {
  const session = useScreenSession(code, screenKey);
  const stored = useGameStore((s) => s.screen);
  // После перезапуска сервера в store остаётся view пропавшей комнаты.
  const view = session.status !== 'closed' && stored?.code === code ? stored : null;
  const media = useScreenPlayback(view?.mediaContext ?? null, view?.phase.kind === 'question' ? view.phase.step.kind : null);
  const sounds = useGameSounds(view?.phase ?? null);
  // Комнаты с этим кодом нет (неверный код или сервер перезапускался).
  if (session.status === 'closed' || session.status === 'forbidden') return <ScreenGate error={session.status} initialCode={code} />;

  const needsSound = (sounds.supported && !sounds.enabled) || Boolean(media.context && !media.soundOn);

  return (
    <>
      {view && view.phase.kind !== 'lobby'
        ? <ScreenGame view={view} phase={view.phase} media={media} />
        : <ScreenLobby code={code} session={session} view={view} />}
      {view && !view.hostConnected && <HostGoneOverlay />}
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
  const [search] = useSearchParams();
  if (!code) return <Navigate to="/screen" replace />;
  const normalizedCode = normalizeCode(code);
  return (
    <>
      <ConnectionBanner role="screen" />
      <ScreenStage key={normalizedCode} code={normalizedCode} screenKey={search.get('key') ?? ''} />
    </>
  );
}
