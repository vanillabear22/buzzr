import type { HostView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { roundOverline, roundTitle } from '@/lib/format';
import { useGameStore } from '@/lib/store';
import { Card, CardContent } from '@/ui/card';
import { ActionBar } from './ActionBar.tsx';
import { FinishedPanel } from './FinishedPanel.tsx';
import { GameToolbar } from './GameToolbar.tsx';
import { HostBoard } from './HostBoard.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { RoundTimer } from './RoundTimer.tsx';
import { ScorePanel } from './ScorePanel.tsx';
import { useHostHotkeys } from './use-host-hotkeys.ts';
import { useHostIntent } from './use-host-intent.ts';

/** Пульт игры: всё, что после лобби. Только отображает view и отправляет намерения. */
export function HostGame({ view, renderControls }: { view: HostView; renderControls: (
  view: HostView, run: ReturnType<typeof useHostIntent>['run'], busy: boolean
) => React.ReactNode }) {
  const { run, busy: pending, error } = useHostIntent();
  // hostReady: связь есть и сервер уже признал сокет ведущим (после resume), иначе действие получит forbidden
  const online = useGameStore((s) => s.connected && s.hostReady);
  // без связи действия ведущего не уходят: блокируем кнопки так же, как на время ожидания ack
  const busy = pending || !online;
  useHostHotkeys(view, run);
  const { phase } = view;
  if (phase.kind === 'lobby') return null;

  const chooserId = phase.kind === 'finished' ? null : phase.chooserId;
  const answeringId = phase.kind === 'question' ? phase.answeringId : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="sticky top-0 z-20 flex flex-col gap-3 bg-background pb-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <GameToolbar view={view} busy={busy} run={run} />
          {view.roundTimer && (phase.kind === 'board' || phase.kind === 'question') && <RoundTimer timer={view.roundTimer} />}
        </div>
        <ActionBar phase={phase} busy={busy} offline={!online} run={run} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {phase.kind === 'roundIntro' && (
            <Card className="gap-3 py-6">
              <CardContent className="flex flex-col gap-3 px-4">
                <div className="flex flex-col gap-1">
                  {roundOverline(phase.round.name, phase.round.index) && (
                    <p className="text-sm text-muted-foreground">{roundOverline(phase.round.name, phase.round.index)}</p>
                  )}
                  <h2 role="status" className="text-2xl font-semibold">
                    {roundTitle(phase.round.name, phase.round.index)}
                  </h2>
                </div>
                {phase.board.themes.length > 0 && (
                  <section aria-label={m.host_game_themes()} className="flex flex-col gap-2">
                    <h3 className="text-sm font-medium text-muted-foreground">{m.host_game_themes()}</h3>
                    <ul className="flex flex-wrap gap-2">
                      {phase.board.themes.map((theme, index) => (
                        <li key={index} className="rounded-md border border-border px-3 py-1 text-sm wrap-anywhere">
                          {theme.name}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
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
        </div>
        <ScorePanel
          players={view.players}
          chooserId={chooserId}
          answeringId={answeringId}
          canSetChooser={phase.kind === 'roundIntro' || phase.kind === 'board' || phase.kind === 'question'}
          busy={busy}
          run={run}
        />
      </div>
    </div>
  );
}
