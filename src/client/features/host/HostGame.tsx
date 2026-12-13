import type { HostView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { roundOverline, roundTitle } from '@/lib/format';
import { questionDeltas } from '@/lib/question-deltas';
import { useGameStore } from '@/lib/store';
import { ActionBar } from './ActionBar.tsx';
import { FinishedPanel } from './FinishedPanel.tsx';
import { HostBoard } from './HostBoard.tsx';
import { HostJournal } from './HostJournal.tsx';
import { HostTopBar } from './HostTopBar.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { ScorePanel } from './ScorePanel.tsx';
import { useHostHotkeys } from './use-host-hotkeys.ts';
import { useHostIntent } from './use-host-intent.ts';

const NO_DELTAS: ReadonlyMap<string, number> = new Map();

/** Пульт игры (Host-Game-*): шапка, слева сцена и панель шага, справа счёт. Только отображает view и шлёт намерения. */
export function HostGame({ view, status, renderControls }: { view: HostView; status?: React.ReactNode; renderControls: (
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
    <>
      <HostTopBar code={view.code} game={{ view, busy, run }} />
      {(status || error) && (
        <div className="flex flex-col gap-2 px-6 pt-4">
          {status}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
      <main className="flex min-h-0 flex-1 gap-4 px-6 py-5">
        <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto">
          {phase.kind === 'roundIntro' && (
            <section className="flex flex-col gap-3 rounded-xl bg-stage p-6">
              {roundOverline(phase.round.name, phase.round.index) && (
                <p className="text-sm text-haze">{roundOverline(phase.round.name, phase.round.index)}</p>
              )}
              <h2 role="status" className="text-2xl font-semibold">
                {roundTitle(phase.round.name, phase.round.index)}
              </h2>
              {phase.board.themes.length > 0 && (
                <section aria-label={m.host_game_themes()} className="flex flex-col gap-2">
                  <h3 className="text-sm font-medium text-haze">{m.host_game_themes()}</h3>
                  <ul className="flex flex-wrap gap-2">
                    {phase.board.themes.map((theme, index) => (
                      <li key={index} className="rounded-md bg-muted px-3 py-1 text-sm wrap-anywhere">
                        {theme.name}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </section>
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
          <ActionBar view={view} busy={busy} offline={!online} run={run} />
          {renderControls(view, run, busy)}
          {phase.kind === 'question' && <HostJournal phase={phase} players={view.players} />}
        </div>
        <ScorePanel
          players={view.players}
          chooserId={chooserId}
          answeringId={answeringId}
          deltas={phase.kind === 'question' ? questionDeltas(phase.results) : NO_DELTAS}
          canSetChooser={phase.kind === 'roundIntro' || phase.kind === 'board' || phase.kind === 'question'}
          busy={busy}
          run={run}
        />
      </main>
    </>
  );
}
