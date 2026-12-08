import { Navigate, useNavigate, useParams } from 'react-router';
import { CodeForm } from '@/features/lobby/CodeForm';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { PlayerRoom } from './PlayerRoom';

/** `/play` без кода: ввод кода комнаты. */
export function PlayEntry() {
  const navigate = useNavigate();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Вход в игру</h1>
      <CodeForm submitLabel="Продолжить" onSubmit={(code) => void navigate(`/join/${code}`)} />
    </main>
  );
}

/** `/join/:code` и `/play/:code`: телефон игрока. */
export function PlayRoute() {
  const { code } = useParams();
  if (!code) return <Navigate to="/play" replace />;
  return (
    <>
      <ConnectionBanner />
      <PlayerRoom code={code.toUpperCase()} />
    </>
  );
}
