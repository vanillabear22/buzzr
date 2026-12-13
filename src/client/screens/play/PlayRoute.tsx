import { m } from '@/i18n';
import { Navigate, useNavigate, useParams } from 'react-router';
import { CodeForm } from '@/features/lobby/CodeForm';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { normalizeCode } from '@/lib/format';
import { PhoneShell } from './PhoneShell';
import { PlayerRoom } from './PlayerRoom';

/** `/play` без кода: ввод кода комнаты (Phone-Code). */
export function PlayEntry() {
  const navigate = useNavigate();
  return (
    <PhoneShell right="home">
      <main className="flex flex-1 flex-col">
        <CodeForm variant="phone" hint={m.play_code_hint()} onSubmit={(code) => void navigate(`/join/${code}`)} />
      </main>
    </PhoneShell>
  );
}

/** `/join/:code` и `/play/:code`: телефон игрока. */
export function PlayRoute() {
  const { code } = useParams();
  if (!code) return <Navigate to="/play" replace />;
  return (
    <>
      <ConnectionBanner role="phone" />
      <PlayerRoom code={normalizeCode(code)} />
    </>
  );
}
