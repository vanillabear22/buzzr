import { m } from '@/i18n';
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { screenMediaContent, type ScreenView } from '../../../shared/game/index.ts';
import { Board } from '@/features/board/Board';
import { RoundIntro } from '@/features/board/RoundIntro';
import { AwaitRevealStatus } from '@/features/question/AwaitRevealStatus';
import { Content, QuestionStage } from '@/features/question/QuestionStage';
import { TvTopBar } from '@/features/question/TvTopBar';
import type { ScreenPlayback } from '@/features/question/use-media-playback';
import { FinalScreen } from '@/features/bids/FinalScreen';
import { SpecialStage } from '@/features/bids/SpecialStage';
import { FinalStandings } from '@/features/scoreboard/FinalStandings';
import { Scoreboard } from '@/features/scoreboard/Scoreboard';
import { playerHex } from '@/lib/player-colors';
import { finalDeltas, questionDeltas } from '@/lib/question-deltas';
import { roundOverline, roundTitle } from '@/lib/format';

type GamePhase = Exclude<ScreenView['phase'], { kind: 'lobby' }>;

const cellId = (themeIndex: number, questionIndex: number) => `cell-${themeIndex}-${questionIndex}`;

/** Общий экран во время игры: переключает заставку, табло, вопрос и итоги по `phase.kind`. */
export function ScreenGame({ view, phase, media }: { view: ScreenView; phase: GamePhase; media: ScreenPlayback }) {
  const items = screenMediaContent(phase);
  const reduced = useReducedMotion();
  const chooserId = phase.kind === 'finished' ? null : phase.chooserId;
  const chooser = view.players.find((p) => p.id === chooserId) ?? null;
  const question = phase.kind === 'question' ? phase : null;
  const answering = question ? view.players.find((p) => p.id === question.answeringId) : undefined;
  const answererColor = answering && question?.step.kind === 'answering' ? playerHex(answering.color) : undefined;
  const lastResult = question?.results.at(-1);
  const step = question?.step.kind;
  const auction = step === 'stake';
  const cat = step === 'secretGive' || step === 'secretPrice';
  const special = question && (auction || cat || (question.questionType === 'secretNoQuestion' && question.solo))
    ? <SpecialStage phase={question} players={view.players} />
    : null;

  return (
    <MotionConfig reducedMotion="user">
      <main className="relative flex h-dvh flex-col gap-4 overflow-hidden p-6 [@media(max-height:600px)]:gap-2 [@media(max-height:600px)]:p-3">
        <div aria-hidden="true" className="bg-glow absolute -top-[22vh] left-[7vw] h-[105vh] w-[86vw]" />
        <LayoutGroup id={view.code}>
          <div className="relative flex min-h-0 flex-1 flex-col gap-4">
            <AnimatePresence initial={false}>
              {phase.kind === 'board' && (
                <motion.div
                  key={phase.round.index}
                  initial={false}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduced ? 0 : 0.3 }}
                  className="absolute inset-0"
                >
                  <Board
                    board={phase.board}
                    round={[roundOverline(phase.round.name, phase.round.index), roundTitle(phase.round.name, phase.round.index)].filter(Boolean).join(' · ')}
                    chooser={chooser}
                    cellId={cellId}
                  />
                </motion.div>
              )}
            </AnimatePresence>
            {phase.kind === 'roundIntro' && (
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
                <RoundIntro name={phase.round.name} index={phase.round.index} themes={phase.board.themes.map((theme) => theme.name)} />
              </div>
            )}
            {phase.kind === 'finished' && (
              <FinalStandings players={view.players} stats={phase.stats} />
            )}
            {phase.kind === 'final' && (
              <>
                <TvTopBar
                  kicker={m.game_final_title()}
                  theme={phase.themeName ?? m.game_final_striking()}
                  price={null}
                  timer={phase.step.kind === 'remove' ? null : phase.timer}
                  players={view.players}
                />
                <FinalScreen
                  phase={phase}
                  players={view.players}
                  question={<Content key={`${phase.round.index}:${phase.themeName}`} items={items} media={media} fit />}
                  answerContent={phase.answerContent ? <Content items={items} media={media} fit compact /> : undefined}
                />
              </>
            )}
            {question && (
              <>
                <TvTopBar
                  kicker={m.common_round_number({ number: question.round.index + 1 })}
                  theme={question.themeName}
                  price={auction || cat ? null : question.price}
                  badge={auction
                    ? <>{m.game_auction_badge()} <span className="font-mono">{question.price}</span></>
                    : cat ? m.game_cat_badge() : null}
                  lock={question.step.kind === 'reading'}
                  timer={question.timer}
                  timerColor={answererColor}
                  queue={question.buzzes.filter((buzz) => buzz.playerId !== question.answeringId)}
                  players={view.players}
                />
                <QuestionStage
                  key={`${question.round.index}:${question.themeIndex}:${question.questionIndex}`}
                  layoutId={cellId(question.themeIndex, question.questionIndex)}
                  items={items}
                  answers={question.answers}
                  media={media}
                  timer={question.step.kind === 'open' || question.step.kind === 'answering' ? question.timer : null}
                  answererColor={answererColor}
                  cover={
                    special ?? (question.step.kind === 'awaitReveal' ? (
                      <AwaitRevealStatus
                        reason={question.step.reason}
                        answerer={view.players.find((p) => p.id === lastResult?.playerId)}
                        delta={lastResult?.delta ?? 0}
                      />
                    ) : null)
                  }
                >
                  {question.solo && question.step.kind === 'answering' && (
                    <p role="status" className="shrink-0 pt-4 text-center text-xl font-semibold lg:text-3xl">
                      {m.screen_answering({ name: answering?.name ?? '', win: question.solo.win })}
                    </p>
                  )}
                </QuestionStage>
              </>
            )}
          </div>
        </LayoutGroup>
        {phase.kind !== 'finished' && (
          <Scoreboard
            hideScores={!view.showPlayerScores}
            players={view.players}
            chooserId={phase.kind === 'board' ? null : chooserId}
            activeId={phase.kind === 'board' ? chooserId : question?.step.kind === 'answering' ? question.answeringId : null}
            deltas={question ? questionDeltas(question.results) : phase.kind === 'final' ? finalDeltas(phase.revealed) : undefined}
          />
        )}
      </main>
    </MotionConfig>
  );
}
