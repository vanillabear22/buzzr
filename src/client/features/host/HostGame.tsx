import { useState } from 'react';
import type { BoardView, HostView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { roundOverline, roundTitle } from '@/lib/format';
import { finalDeltas, questionDeltas } from '@/lib/question-deltas';
import { useGameStore } from '@/lib/store';
import { ActionBar } from './ActionBar.tsx';
import { cardClosed, cardKey } from './closed-card.ts';
import { FinishedPanel } from './FinishedPanel.tsx';
import { HostBoard } from './HostBoard.tsx';
import { HostJournal } from './HostJournal.tsx';
import { HostSpecial } from './HostSpecial.tsx';
import { HostTopBar } from './HostTopBar.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { ClaimRequests } from './ClaimRequests.tsx';
import { ScorePanel } from './ScorePanel.tsx';
import { activeClips } from './screen-clips.ts';
import { VerdictReasons } from './VerdictReasons.tsx';
import { ScreenMediaPanel } from './ScreenMediaControls.tsx';
import { useHostHotkeys } from './use-host-hotkeys.ts';
import { useHostIntent } from './use-host-intent.ts';
import { useScreenMedia } from './use-screen-media.ts';

const NO_DELTAS: ReadonlyMap<string, number> = new Map();

/** «5 тем × 5 вопросов · …»: вопросов — по самой длинной теме. */
function roundSummary(board: BoardView): string {
  const questions = Math.max(0, ...board.themes.map((theme) => theme.cells.length));
  return `${m.packs_stat_themes({ count: board.themes.length })} × ${m.packs_stat_questions({ count: questions })} · ${m.host_round_on_screens()}`;
}

/** Пульт игры (Host-Game-*): шапка, слева сцена и панель шага, справа счёт. Только отображает view и шлёт намерения. */
export function HostGame({ view, status, renderControls }: { view: HostView; status?: React.ReactNode; renderControls: (
  view: HostView, run: ReturnType<typeof useHostIntent>['run'], busy: boolean, onOpenCard: (() => void) | undefined
) => React.ReactNode }) {
  const { run, removePlayer, busy: pending, error } = useHostIntent();
  // hostReady: связь есть и сервер уже признал сокет ведущим (после resume), иначе действие получит forbidden
  const online = useGameStore((s) => s.connected && s.hostReady);
  // без связи действия ведущего не уходят: блокируем кнопки так же, как на время ожидания ack
  const busy = pending || !online;
  useHostHotkeys(view, run);
  const { phase } = view;
  const [openedCard, setOpenedCard] = useState<string | null>(null);
  const onOpenCard = cardClosed(view, openedCard) ? () => setOpenedCard(cardKey(view)) : undefined;
  const clips = activeClips(phase);
  const special = phase.kind === 'question' && ['secretGive', 'secretPrice', 'stake'].includes(phase.step.kind);
  const screenMedia = useScreenMedia(clips.length > 0 ? view.mediaContext : null);
  if (phase.kind === 'lobby') return null;

  // Клип, который сейчас играет на экране: панель шага говорит «Видео идёт на экране».
  const playingClip = clips.find((clip) => screenMedia.statusOf(clip.index)?.state === 'playing');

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
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
            {phase.kind === 'roundIntro' && (
              <section className="flex min-h-[280px] flex-1 flex-col justify-center gap-4 rounded-xl bg-stage p-8">
                {roundOverline(phase.round.name, phase.round.index) && (
                  <p className="text-[13px] text-haze">{roundOverline(phase.round.name, phase.round.index)}</p>
                )}
                <h2 role="status" className="font-title text-[40px] leading-tight font-bold wrap-anywhere">
                  {roundTitle(phase.round.name, phase.round.index)}
                </h2>
                {phase.board.themes.length > 0 && (
                  <ul aria-label={m.common_round_themes()} className="flex flex-wrap gap-2">
                    {phase.board.themes.map((theme, index) => (
                      <li key={index} className="rounded-md bg-muted px-2 py-[3px] text-xs font-medium text-haze wrap-anywhere">
                        {theme.name}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-[13px] text-haze">{roundSummary(phase.board)}</p>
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
            {phase.kind === 'question' && (special
              ? <HostSpecial view={view} phase={phase} busy={busy} run={run} />
              : <QuestionCard phase={phase} onOpen={onOpenCard} />)}
            {phase.kind === 'question' && phase.answerText !== null && (
              <section aria-label={m.host_player_answer()} className="flex shrink-0 items-baseline gap-3 rounded-xl bg-stage px-6 py-4">
                <h3 className="shrink-0 text-xs text-haze">{m.host_player_answer()}</h3>
                <p className="min-w-0 text-lg leading-snug font-semibold wrap-anywhere">{phase.answerText || m.common_no_answer()}</p>
              </section>
            )}
            {phase.kind === 'question' && !phase.group && (!onOpenCard || phase.step.kind === 'reveal') && (
              <VerdictReasons results={phase.results} players={view.players} />
            )}
            <ScreenMediaPanel media={screenMedia} clips={clips} />
            {phase.kind === 'finished' && (
              <>
                <FinishedPanel players={view.players} stats={phase.stats} rating={view.rating} onRate={(stars) => void run({ type: 'rate', stars })} disabled={busy} />
                <span className="flex-1" />
              </>
            )}
            {renderControls(view, run, busy, onOpenCard)}
            {phase.kind === 'question' && <HostJournal phase={phase} players={view.players} hidden />}
          </div>
          {!special && <ActionBar view={view} busy={busy} run={run} playing={playingClip?.kind} />}
        </div>
        <ScorePanel
          players={view.players}
          chooserId={chooserId}
          answeringId={answeringId}
          deltas={phase.kind === 'question' ? questionDeltas(phase.results) : phase.kind === 'final' ? finalDeltas(phase.revealed) : NO_DELTAS}
          canSetChooser={phase.kind === 'roundIntro' || phase.kind === 'board' || phase.kind === 'question'}
          hint={phase.kind === 'finished' ? m.host_score_hint_finished() : undefined}
          busy={busy}
          run={run}
          remove={(playerId) => void removePlayer(playerId)}
        >
          <ClaimRequests view={view} disabled={!online} />
        </ScorePanel>
      </main>
    </>
  );
}
