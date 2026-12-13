import { ExternalLink } from 'lucide-react';
import { HostGame } from '@/features/host/HostGame';
import { HostTopBar } from '@/features/host/HostTopBar';
import { renderStageControls } from './StageControls.tsx';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { m } from '@/i18n';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useHostSession } from '@/lib/hooks/use-host-session';
import { useGameStore } from '@/lib/store';
import { Button } from '@/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/ui/card';
import { HostLobby } from './HostLobby';

/** Пульт ведущего: тихий рабочий инструмент. Лобби и игра — два режима одного экрана. */
export function HostScreen() {
  const { state: session, retry } = useHostSession();
  const view = useGameStore((s) => s.host);
  const { run, error } = useAsyncAction();

  const inGame = view !== null && view.phase.kind !== 'lobby';

  const status = (
    <>
      {session.status === 'not_local' && (
        <Card className="max-w-xl gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle>{m.host_screen_forbidden_title()}</CardTitle>
          </CardHeader>
          <CardContent className="px-4 text-sm text-muted-foreground">
            {m.host_screen_forbidden_description()}
          </CardContent>
        </Card>
      )}
      {session.status === 'error' && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p className="text-destructive">{m.host_screen_error_retrying({ message: session.message })}</p>
          <Button type="button" size="sm" variant="outline" onClick={retry}>
            {m.host_screen_retry()}
          </Button>
        </div>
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
        <ConnectionBanner />
        <HostTopBar code={ready ? view.code : null} />
        {(!ready || error) && (
          <div className="flex flex-col gap-4 px-6 pt-5">
            {status}
            {session.status === 'connecting' && <p className="text-sm text-haze">{m.host_screen_creating()}</p>}
          </div>
        )}
        {ready && <HostLobby view={view} hostToken={session.session.hostToken} run={run} />}
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <ConnectionBanner />
      <main className="mx-auto flex max-w-7xl flex-col gap-4 p-4 md:p-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <h1 className="text-2xl font-semibold">{m.host_screen_title()}</h1>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span>{view.pack?.name}</span>
            <span className="font-mono" aria-label={m.host_lobby_room_code_aria({ code: view.code.split('').join(' ') })}>
              {view.code}
            </span>
            <Button asChild variant="outline" size="sm">
              <a href={`/screen/${view.code}`} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden="true" />
                {m.host_screen_open_screen()}
              </a>
            </Button>
          </div>
        </header>
        {status}
        <HostGame view={view} renderControls={renderStageControls} />
      </main>
    </div>
  );
}
