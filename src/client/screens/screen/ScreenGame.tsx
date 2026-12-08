import { m } from '@/i18n';
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import type { ScreenView } from '../../../shared/game/index.ts';
import { Board } from '@/features/board/Board';
import { RoundIntro } from '@/features/board/RoundIntro';
import { AnsweringOverlay, StepStatus } from '@/features/question/BuzzPanel';
import { AwaitRevealStatus } from '@/features/question/AwaitRevealStatus';
import { Content, QuestionStage, SoundButton } from '@/features/question/QuestionStage';
import { FinalScreen } from '@/features/bids/FinalScreen';
import { specialStatus } from '@/features/bids/status';
import { FinalStandings } from '@/features/scoreboard/FinalStandings';
import { ScoreChanges } from '@/features/scoreboard/ScoreChanges';
import { scoreChanges } from '@/features/scoreboard/standings';
import { Scoreboard } from '@/features/scoreboard/Scoreboard';
import { Timer } from '@/features/timer/Timer';

type GamePhase = Exclude<ScreenView['phase'], { kind: 'lobby' }>;

const cellId = (themeIndex: number, questionIndex: number) => `cell-${themeIndex}-${questionIndex}`;

/** Общий экран во время игры: переключает заставку, табло, вопрос и итоги по `phase.kind`. */
export function ScreenGame({ view, phase }: { view: ScreenView; phase: GamePhase }) {
  // Одно действие пользователя разблокирует звук на всю сессию экрана
  const [soundOn, setSoundOn] = useState(false);
  const reduced = useReducedMotion();
  const chooserId = phase.kind === 'finished' ? null : phase.chooserId;
  const chooser = view.players.find((p) => p.id === chooserId) ?? null;
  const answering = phase.kind === 'question' ? view.players.find((p) => p.id === phase.answeringId) : undefined;
  const timer = phase.kind === 'question' && phase.timer ? <Timer timer={phase.timer} /> : null;

  const changes = phase.kind === 'question' ? scoreChanges(phase.results, view.players) : [];

  const lastResult = phase.kind === 'question' ? phase.results.at(-1) : undefined;
  const lastAnswerer = view.players.find((p) => p.id === lastResult?.playerId);

  const special = phase.kind === 'question' ? specialStatus(phase, view.players) : '';

  return (
    <MotionConfig reducedMotion="user">
      <main className="flex h-dvh flex-col overflow-hidden">
        <LayoutGroup id={view.code}>
          <div className="relative flex min-h-0 flex-1 flex-col">
            <AnimatePresence initial={false}>
              {phase.kind === 'board' && (
                <motion.div
                  key={phase.round.index}
                  initial={false}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduced ? 0 : 0.3 }}
                  className="absolute inset-0"
                >
                  <Board board={phase.board} round={phase.round.name} chooser={chooser} cellId={cellId} />
                </motion.div>
              )}
            </AnimatePresence>
            {phase.kind === 'roundIntro' && (
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
                <RoundIntro name={phase.round.name} index={phase.round.index} themes={phase.board.themes.map((theme) => theme.name)} />
              </div>
            )}
            {phase.kind === 'finished' && (
              <div className="flex min-h-0 flex-1 overflow-auto p-4 lg:p-8">
                <FinalStandings players={view.players} stats={phase.stats} />
              </div>
            )}
            {phase.kind === 'final' && (
              <section className="flex min-h-0 flex-1 flex-col items-center overflow-auto p-4 text-[2rem] lg:p-8">
                <div className="my-auto flex w-full max-w-7xl">
                  <FinalScreen phase={phase} players={view.players}>
                    {phase.timer && <Timer timer={phase.timer} className="w-full max-w-4xl" />}
                    <Content key={`${phase.round.index}:${phase.themeName}`} items={phase.content} soundOn={soundOn} />
                    {!soundOn && phase.content.some(item => item.kind === 'audio' || item.kind === 'video') &&
                      <SoundButton onEnable={() => setSoundOn(true)} />}
                  </FinalScreen>
                </div>
              </section>
            )}
            {phase.kind === 'question' && (
              <>
                <QuestionStage
                  key={`${phase.round.index}:${phase.themeIndex}:${phase.questionIndex}`}
                  layoutId={cellId(phase.themeIndex, phase.questionIndex)}
                  themeName={phase.themeName}
                  price={phase.price}
                  content={phase.content}
                  answers={phase.answers}
                  answerContent={phase.answerContent}
                  soundOn={soundOn}
                  onEnableSound={() => setSoundOn(true)}
                  result={phase.step.kind === 'reveal' ? <ScoreChanges changes={changes} /> : null}
                >
                  {phase.step.kind === 'awaitReveal' && (
                    <AwaitRevealStatus reason={phase.step.reason} answerer={lastAnswerer}>
                      <ScoreChanges changes={changes} />
                    </AwaitRevealStatus>
                  )}
                  {special && <div className="text-center text-2xl lg:text-4xl"><p>{special}</p>{timer}</div>}
                  {phase.solo && phase.step.kind === 'answering' && (
                    <p role="status" className="text-center text-xl font-semibold lg:text-3xl">
                      {m.screen_answering({ name: answering?.name ?? '', win: phase.solo.win })}
                    </p>
                  )}
                  {(phase.step.kind === 'reading' || phase.step.kind === 'open') && (
                    <StepStatus
                      step={phase.step.kind}
                      timer={timer}
                      buzzes={phase.buzzes}
                      players={view.players}
                      falseStarts={phase.falseStarts}
                    />
                  )}
                </QuestionStage>
                <AnimatePresence>
                  {phase.step.kind === 'answering' && !phase.solo && (
                    <AnsweringOverlay key={phase.answeringId ?? 'none'} player={answering} buzzes={phase.buzzes} players={view.players} timer={timer} />
                  )}
                </AnimatePresence>
              </>
            )}
          </div>
        </LayoutGroup>
        {phase.kind !== 'finished' && (
          <Scoreboard
            players={view.players}
            chooserId={phase.kind === 'board' ? null : chooserId}
            activeId={phase.kind === 'question' ? phase.answeringId : null}
          />
        )}
      </main>
    </MotionConfig>
  );
}
