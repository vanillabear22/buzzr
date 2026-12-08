import { Zap } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { CodeForm } from '@/features/lobby/CodeForm';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { useScreenSession } from '@/lib/hooks/use-screen-session';
import { useGameStore } from '@/lib/store';
import { ScreenGame } from './ScreenGame';
import { ScreenLobby } from './ScreenLobby';

/** Вход на общий экран: логотип со ссылкой на главную и форма кода. */
function ScreenGate({ title, message, children }: { title: string; message?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="px-6 py-5 sm:px-8">
        <Link
          to="/"
          aria-label="Buzzr: на главную"
          className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-paper"
        >
          <span className="grid size-9 place-items-center rounded-xl bg-paper text-ink">
            <Zap aria-hidden="true" className="size-5 fill-current" />
          </span>
          <span className="font-title text-2xl font-bold tracking-tight">Buzzr</span>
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
    <ScreenGate title="Общий экран">
      <CodeForm submitLabel="Открыть экран" onSubmit={(code) => void navigate(`/screen/${code}`)} />
    </ScreenGate>
  );
}

/** Комнаты с этим кодом нет (неверный код или сервер перезапускался). */
function ScreenClosed() {
  const navigate = useNavigate();
  return (
    <ScreenGate title="Комната не найдена" message="Комната закрыта или код неверный. Попросите у ведущего новый код.">
      <CodeForm submitLabel="Открыть экран" onSubmit={(code) => void navigate(`/screen/${code}`)} />
    </ScreenGate>
  );
}

/** Лобби до старта игры, дальше экран игры по `phase.kind`. Подключение к комнате одно на оба. */
function ScreenStage({ code }: { code: string }) {
  const session = useScreenSession(code);
  const stored = useGameStore((s) => s.screen);
  const view = stored?.code === code ? stored : null;
  // раньше view: после перезапуска сервера в store остаётся view пропавшей комнаты
  if (session.status === 'closed') return <ScreenClosed />;
  if (view && view.phase.kind !== 'lobby') return <ScreenGame view={view} phase={view.phase} />;
  return <ScreenLobby code={code} session={session} view={view} />;
}

/** `/screen/:code`: общий экран комнаты. */
export function ScreenRoute() {
  const { code } = useParams();
  if (!code) return <Navigate to="/screen" replace />;
  return (
    <>
      <ConnectionBanner />
      <ScreenStage key={code.toUpperCase()} code={code.toUpperCase()} />
    </>
  );
}
