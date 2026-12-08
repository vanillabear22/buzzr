import { m } from '@/i18n';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { CodeForm } from '@/features/lobby/CodeForm';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { normalizeCode } from '@/lib/format';
import { Logo } from '@/ui/logo';
import { PlayerRoom } from './PlayerRoom';

/** `/play` без кода: ввод кода комнаты. */
export function PlayEntry() {
  const navigate = useNavigate();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <Link to="/" className="flex items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-paper" aria-label={m.play_home_aria()}>
        <Logo />
      </Link>
      <h1 className="text-2xl font-semibold">{m.play_join_title()}</h1>
      <CodeForm submitLabel={m.play_continue()} onSubmit={(code) => void navigate(`/join/${code}`)} />
      <Link to="/" className="text-sm text-haze underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-paper">
        {m.play_home_link()}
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
      <PlayerRoom code={normalizeCode(code)} />
    </>
  );
}
