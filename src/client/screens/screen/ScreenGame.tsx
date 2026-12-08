import { AnimatePresence, MotionConfig } from 'motion/react';
import { useState } from 'react';
import type { ScreenView } from '../../../shared/game/index.ts';
import { Board } from '@/features/board/Board';
import { RoundIntro } from '@/features/board/RoundIntro';
import { AnsweringOverlay, StepStatus } from '@/features/question/BuzzPanel';
import { QuestionStage } from '@/features/question/QuestionStage';
import { FinalStandings } from '@/features/scoreboard/FinalStandings';
import { Scoreboard } from '@/features/scoreboard/Scoreboard';
import { Timer } from '@/features/timer/Timer';

type GamePhase = Exclude<ScreenView['phase'], { kind: 'lobby' }>;

const cellId = (themeIndex: number, questionIndex: number) => `cell-${themeIndex}-${questionIndex}`;

/** Общий экран во время игры: переключает заставку, табло, вопрос и итоги по `phase.kind`. */
export function ScreenGame({ view, phase }: { view: ScreenView; phase: GamePhase }) {
  // Одно действие пользователя разблокирует звук на всю сессию экрана
  const [soundOn, setSoundOn] = useState(false);
  const chooserId = phase.kind === 'finished' ? null : phase.chooserId;
  const chooser = view.players.find((p) => p.id === chooserId) ?? null;
  const answering = phase.kind === 'question' ? view.players.find((p) => p.id === phase.answeringId) : undefined;
  const timer = phase.kind === 'question' && phase.timer ? <Timer timer={phase.timer} /> : null;

  return (
    <MotionConfig reducedMotion="user">
      <main className="flex h-screen flex-col overflow-hidden">
        <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center">
          {phase.kind === 'roundIntro' && <RoundIntro name={phase.round.name} index={phase.round.index} />}
          {phase.kind === 'board' && <Board board={phase.board} round={phase.round.name} chooser={chooser} cellId={cellId} />}
          {phase.kind === 'finished' && <FinalStandings players={view.players} stats={phase.stats} />}
          {phase.kind === 'question' && (
            <>
              <QuestionStage
                layoutId={cellId(phase.themeIndex, phase.questionIndex)}
                themeName={phase.themeName}
                price={phase.price}
                content={phase.content}
                answers={phase.answers}
                answerContent={phase.answerContent}
                soundOn={soundOn}
                onEnableSound={() => setSoundOn(true)}
              >
                {phase.step.kind !== 'answering' && phase.step.kind !== 'reveal' && (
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
                {phase.step.kind === 'answering' && (
                  <AnsweringOverlay key={phase.answeringId ?? 'none'} player={answering} buzzes={phase.buzzes} players={view.players} timer={timer} />
                )}
              </AnimatePresence>
            </>
          )}
        </div>
        {phase.kind !== 'finished' && (
          <Scoreboard players={view.players} chooserId={chooserId} activeId={phase.kind === 'question' ? phase.answeringId : null} />
        )}
      </main>
    </MotionConfig>
  );
}
