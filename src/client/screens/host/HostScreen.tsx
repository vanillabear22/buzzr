import { HostGame } from '@/features/host/HostGame';
import { HostTopBar } from '@/features/host/HostTopBar';
import { StageControls } from './StageControls.tsx';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { m } from '@/i18n';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useHostSession } from '@/lib/hooks/use-host-session';
import { useGameStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { ProcessStatus } from '@/ui/process-status';
import { Section } from '@/ui/section';
import { HostLobby } from './HostLobby';
import { ChooseRoom } from './ChooseRoom';

/** Пульт ведущего: тихий рабочий инструмент. Лобби и игра — два режима одного экрана. */
export function HostScreen() {
  const { state: session, retry, choose } = useHostSession();
  const view = useGameStore((s) => s.host);
  const { run, error } = useAsyncAction();

  const inGame = view !== null && view.phase.kind !== 'lobby';

  const status = (
    <>
      {session.status === 'not_local' && (
        <Section title={m.host_screen_forbidden_title()} className="w-full max-w-xl">
          <p className="text-sm text-paper">{m.host_screen_forbidden_description()}</p>
        </Section>
      )}
      {session.status === 'choose' && <ChooseRoom rooms={session.rooms} onChoose={choose} />}
      {session.status === 'replaced' && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p>{m.host_screen_replaced()}</p>
          <Button type="button" size="sm" onClick={retry}>
            {m.host_screen_take_back()}
          </Button>
        </div>
      )}
      {session.status === 'error' && (
        <ProcessStatus
          error
          size={inGame ? 'inline' : 'page'}
          action={<Button type="button" size="bar" variant="secondary" onClick={retry}>{m.common_retry()}</Button>}
        >
          {m.host_screen_error_retrying({ message: session.message })}
        </ProcessStatus>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );

  if (!inGame) {
    const ready = session.status === 'ready' && view !== null;
    return (
      <div className="flex h-dvh min-h-[560px] flex-col text-sm">
        <ConnectionBanner role="host" />
        <HostTopBar code={ready ? view.code : null} />
        {/* без комнаты экран — одна карточка, её ставим по центру; ошибка в лобби — полосой над ним */}
        {(!ready || error) && (
          <div className={cn('flex flex-col gap-4 px-6', ready ? 'pt-5' : 'flex-1 items-center justify-center py-5')}>
            {status}
            {session.status === 'connecting' && <ProcessStatus size="page">{m.host_screen_creating()}</ProcessStatus>}
          </div>
        )}
        {ready && <HostLobby view={view} hostToken={session.session.hostToken} run={run} />}
      </div>
    );
  }

  return (
    <div className="flex h-dvh min-h-[560px] flex-col text-sm">
      <ConnectionBanner role="host" />
      <HostGame view={view} status={session.status === 'ready' && !error ? null : status} renderControls={(game, run, busy, onOpenCard) => <StageControls view={game} run={run} busy={busy} onOpenCard={onOpenCard} />} />
    </div>
  );
}
