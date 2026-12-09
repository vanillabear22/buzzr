import { ExternalLink } from 'lucide-react';
import { HostGame } from '@/features/host/HostGame';
import { renderStageControls } from './StageControls.tsx';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { m } from '@/i18n';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useHostSession } from '@/lib/hooks/use-host-session';
import { useGameStore } from '@/lib/store';
import { Button } from '@/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/ui/card';
import { cn } from '@/lib/utils';
import { HostLobby } from './HostLobby';

/** Пульт ведущего: тихий рабочий инструмент. Лобби и игра — два режима одного экрана. */
export function HostScreen() {
  const { state: session, retry } = useHostSession();
  const view = useGameStore((s) => s.host);
  const { run, error } = useAsyncAction();

  const inGame = view !== null && view.phase.kind !== 'lobby';

  return (
    <div className="min-h-screen">
      <ConnectionBanner />
      <main className={cn('mx-auto flex flex-col gap-4 p-4 md:p-6', inGame ? 'max-w-7xl' : 'max-w-6xl 2xl:max-w-[88rem] 2xl:gap-6 2xl:p-8')}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <h1 className={cn('text-2xl font-semibold', !inGame && '2xl:text-3xl')}>{m.host_screen_title()}</h1>
          {session.status === 'ready' && view ? (
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              {inGame && <span>{view.pack?.name}</span>}
              {inGame && (
                <span className="font-mono" aria-label={m.host_lobby_room_code_aria({ code: view.code.split('').join(' ') })}>
                  {view.code}
                </span>
              )}
              <Button asChild variant="outline" size="sm" className={cn(!inGame && '2xl:h-10 2xl:text-base')}>
                <a href={`/screen/${view.code}`} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden="true" />
                  {m.host_screen_open_screen()}
                </a>
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{m.host_screen_lobby()}</p>
          )}
        </header>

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

        {session.status !== 'ready' || !view ? (
          session.status === 'connecting' && <p className="text-sm text-muted-foreground">{m.host_screen_creating()}</p>
        ) : inGame ? (
          <HostGame view={view} renderControls={renderStageControls} />
        ) : (
          <HostLobby view={view} hostToken={session.session.hostToken} run={run} />
        )}
      </main>
    </div>
  );
}
