import type { HostView } from '../../../shared/game/index.ts';
import { Card, CardContent } from '@/ui/card';
import { ActionBar } from './ActionBar.tsx';
import { FinishedPanel } from './FinishedPanel.tsx';
import { GameToolbar } from './GameToolbar.tsx';
import { HostBoard } from './HostBoard.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { ScorePanel } from './ScorePanel.tsx';
import { useHostHotkeys } from './use-host-hotkeys.ts';
import { useHostIntent } from './use-host-intent.ts';

/** Пульт игры: всё, что после лобби. Только отображает view и отправляет намерения. */
export function HostGame({ view, renderControls }: { view: HostView; renderControls: (
  view: HostView, run: ReturnType<typeof useHostIntent>['run'], busy: boolean
) => React.ReactNode }) {
  const { run, busy, error } = useHostIntent();
  useHostHotkeys(view, run);
  const { phase } = view;
  if (phase.kind === 'lobby') return null;

  const chooserId = phase.kind === 'finished' ? null : phase.chooserId;
  const answeringId = phase.kind === 'question' ? phase.answeringId : null;

  return (
    <div className="flex flex-col gap-4">
      <GameToolbar view={view} busy={busy} run={run} />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {phase.kind === 'roundIntro' && (
            <Card className="gap-2 py-6">
              <CardContent className="flex flex-col gap-1 px-4">
                <p className="text-sm text-muted-foreground">Раунд {phase.round.index + 1}</p>
                <h2 role="status" className="text-2xl font-semibold">
                  {phase.round.name}
                </h2>
              </CardContent>
            </Card>
          )}
          {phase.kind === 'board' && (
            <HostBoard
              board={phase.board}
              chooser={view.players.find((player) => player.id === phase.chooserId)}
              disabled={busy}
              onPick={(themeIndex, questionIndex) => void run({ type: 'pick', themeIndex, questionIndex })}
            />
          )}
          {phase.kind === 'question' && <QuestionCard view={view} phase={phase} />}
          {phase.kind === 'finished' && <FinishedPanel players={view.players} stats={phase.stats} />}
          {renderControls(view, run, busy)}
          <ActionBar phase={phase} busy={busy} run={run} />
        </div>
        <ScorePanel players={view.players} chooserId={chooserId} answeringId={answeringId} busy={busy} run={run} />
      </div>
    </div>
  );
}
