import { Zap } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { CodeForm } from '@/features/lobby/CodeForm';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { PlayerRoom } from './PlayerRoom';

/** `/play` без кода: ввод кода комнаты. */
export function PlayEntry() {
  const navigate = useNavigate();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <Link to="/" className="flex items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-paper" aria-label="Buzzr, на главную">
        <span className="grid size-9 place-items-center rounded-xl bg-paper text-ink">
          <Zap aria-hidden="true" className="size-5 fill-current" />
        </span>
        <span className="font-title text-2xl font-bold tracking-tight">Buzzr</span>
      </Link>
      <h1 className="text-2xl font-semibold">Вход в игру</h1>
      <CodeForm submitLabel="Продолжить" onSubmit={(code) => void navigate(`/join/${code}`)} />
      <Link to="/" className="text-sm text-haze underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-paper">
        На главную
      </Link>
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
