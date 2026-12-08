import { Navigate, useNavigate, useParams } from 'react-router';
import { CodeForm } from '@/features/lobby/CodeForm';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { ScreenLobby } from './ScreenLobby';

/** `/screen` без кода: ввод кода комнаты. */
export function ScreenEntry() {
  const navigate = useNavigate();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 p-8">
      <h1 className="text-4xl font-semibold">Общий экран</h1>
      <CodeForm submitLabel="Открыть экран" onSubmit={(code) => void navigate(`/screen/${code}`)} />
    </main>
  );
}

/** `/screen/:code`: общий экран комнаты. */
export function ScreenRoute() {
  const { code } = useParams();
  if (!code) return <Navigate to="/screen" replace />;
  return (
    <>
      <ConnectionBanner />
      <ScreenLobby code={code.toUpperCase()} />
    </>
  );
}
