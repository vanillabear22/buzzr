import { Navigate, useNavigate, useParams } from 'react-router';
import { CodeForm } from '@/features/lobby/CodeForm';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { useScreenSession } from '@/lib/hooks/use-screen-session';
import { useGameStore } from '@/lib/store';
import { ScreenGame } from './ScreenGame';
import { ScreenLobby } from './ScreenLobby';

/** `/screen` без кода: ввод кода комнаты. */
export function ScreenEntry() {
  const navigate = useNavigate();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 p-6">
      <h1 className="text-center text-3xl font-semibold lg:text-5xl">Общий экран</h1>
      <CodeForm submitLabel="Открыть экран" onSubmit={(code) => void navigate(`/screen/${code}`)} />
    </main>
  );
}

/** Лобби до старта игры, дальше экран игры по `phase.kind`. Подключение к комнате одно на оба. */
function ScreenStage({ code }: { code: string }) {
  const session = useScreenSession(code);
  const stored = useGameStore((s) => s.screen);
  const view = stored?.code === code ? stored : null;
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
      <ScreenStage code={code.toUpperCase()} />
    </>
  );
}
