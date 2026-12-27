import { m } from '@/i18n';
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { HostTalk } from '@/features/talk/HostTalk';
import { answerText, screenMediaContent, type ScreenView } from '../../../shared/game/index.ts';
import { Board } from '@/features/board/Board';
import { RoundIntro } from '@/features/board/RoundIntro';
import { Content, QuestionStage } from '@/features/question/QuestionStage';
import { AskHost, WrittenAnswer } from '@/features/question/WrittenAnswer';
import { TvTopBar } from '@/features/question/TvTopBar';
import type { ScreenPlayback } from '@/features/question/use-media-playback';
import { FinalScreen, Reveal } from '@/features/bids/FinalScreen';
import { GroupAnswers, Submitted } from '@/features/bids/GroupTiles';
import { SpecialStage } from '@/features/bids/SpecialStage';
import { activePlayer } from '@/features/scoreboard/active-player';
import { FinalStandings } from '@/features/scoreboard/FinalStandings';
import { Scoreboard } from '@/features/scoreboard/Scoreboard';
import { playerHex } from '@/lib/player-colors';
import { finalDeltas, questionDeltas } from '@/lib/question-deltas';
import { questionTypeLabel, roundOverline, roundTitle } from '@/lib/format';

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
  const answererColor = answering && playerHex(answering.color);
  const step = question?.step.kind;
  const judging = (phase.kind === 'question' || phase.kind === 'final') && phase.waitsForHost ? <AskHost /> : (
    <p role="status" className="shrink-0 pt-4 text-center font-semibold text-haze text-[length:calc(var(--u)*40)]">
      {view.hostMode === 'auto' ? m.game_checking() : m.game_judging()}
    </p>
  );
  // Письменный ответ нажавшего: пока его проверяют и до следующего нажатия, чтобы все успели прочитать.
  const last = question?.group || question?.options.length ? undefined : question?.results.at(-1);
  const written = question && question.answerText !== null ? { playerId: question.answeringId, text: question.answerText }
    : last?.answer !== undefined && (step === 'open' || step === 'awaitReveal') ? { playerId: last.playerId, text: last.answer } : null;
  const auction = step === 'stake';
  const cat = step === 'secretGive' || step === 'secretPrice';
  const special = question && (auction || cat || (question.questionType === 'secretNoQuestion' && question.solo))
    ? <SpecialStage phase={question} players={view.players} />
    : null;
  // Ставка всех раскрывается по одному, как финал. Без итогов ведущий показал ответ, не дожидаясь ответов игроков.
  const reveal = question?.group?.staked && question.results.length > 0 ? (
    <Reveal
      participants={question.group.participants}
      revealed={question.results.map((r) => ({ playerId: r.playerId, correct: r.correct, stake: Math.abs(r.delta), answer: answerText(question, r.answer ?? '') }))}
      answers={question.answers}
      players={view.players}
      answerContent={question.answerContent?.length ? <Content items={items} media={media} answers={question.answers} /> : undefined}
    />
  ) : null;

  return (
    <MotionConfig reducedMotion="user">
      {/* Всё в долях макета 1920×1080, как в лобби; `--spacing` масштабирует отступы и размеры Tailwind. */}
      <main className="relative flex h-dvh flex-col gap-4 overflow-hidden p-6 [--spacing:calc(var(--u)*4)] [--u:min(calc(100vw/1920),calc(100dvh/1080))]">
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
                    timer={phase.timer}
                    cellId={cellId}
                  />
                </motion.div>
              )}
            </AnimatePresence>
            {phase.kind === 'roundIntro' && (
              <div className="flex min-h-0 flex-1 p-4">
                <RoundIntro name={phase.round.name} index={phase.round.index} themes={phase.board.themes.map((theme) => theme.name)} />
              </div>
            )}
            {phase.kind === 'finished' && (
              <FinalStandings players={view.players} stats={phase.stats} />
            )}
            {phase.kind === 'final' && (
              <>
                <TvTopBar
                  kicker={m.common_final()}
                  theme={phase.themeName ?? m.common_final_striking()}
                  price={null}
                  timer={phase.step.kind === 'remove' ? null : phase.timer}
                  players={view.players}
                />
                <FinalScreen
                  phase={phase}
                  players={view.players}
                  question={<Content key={`${phase.round.index}:${phase.themeName}`} items={items} media={media} options={phase.options} optionsNow />}
                  judging={judging}
                  answerContent={phase.answerContent ? <Content items={items} media={media} answers={phase.answers} /> : undefined}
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
                    ? <>{m.game_auction_badge({ type: questionTypeLabel('stake') })} <span className="font-mono">{question.price}</span></>
                    : cat ? questionTypeLabel(question.questionType) : question.group ? questionTypeLabel(question.group.staked ? 'stakeAll' : 'forAll') : null}
                  lock={question.step.kind === 'reading' && !question.group}
                  timer={question.timer}
                  answerer={answering}
                  queue={question.buzzes.filter(({ playerId }) => playerId !== question.answeringId && !question.excluded.includes(playerId))}
                  players={view.players}
                />
                <QuestionStage
                  key={`${question.round.index}:${question.themeIndex}:${question.questionIndex}`}
                  layoutId={cellId(question.themeIndex, question.questionIndex)}
                  theme={question.themeName}
                  price={question.price}
                  items={items}
                  answers={question.answers}
                  options={question.options}
                  optionsNow={question.step.kind !== 'reading'}
                  frames={question.frames}
                  results={question.results}
                  players={question.group ? view.players : undefined}
                  media={media}
                  timer={auction ? null : question.timer}
                  answererColor={answererColor}
                  cover={special ?? reveal}
                >
                  {question.group?.staked && step === 'groupStake' && (
                    <Submitted participants={question.group.participants} players={view.players} done={question.group.staked} />
                  )}
                  {question.group && step === 'groupAnswer' && (
                    <Submitted participants={question.group.participants} players={view.players} done={question.group.submitted} />
                  )}
                  {step === 'groupJudge' && judging}
                  {question.group && !reveal && step === 'reveal' && question.options.length === 0 && question.results.length > 0 && (
                    <GroupAnswers results={question.results} players={view.players} />
                  )}
                  {written && <WrittenAnswer player={view.players.find((p) => p.id === written.playerId)} text={written.text} />}
                  {question.answerText !== null && judging}
                  {question.solo && question.step.kind === 'answering' && question.answerText === null && (
                    <p role="status" className="shrink-0 pt-4 text-center font-semibold text-[length:calc(var(--u)*30)]">
                      {m.screen_answering({ name: answering?.name ?? '', win: question.solo.win })}
                    </p>
                  )}
                </QuestionStage>
              </>
            )}
          </div>
        </LayoutGroup>
        {view.hostMode === 'auto' && <HostTalk players={view.players} />}
        {phase.kind !== 'finished' && view.showScreenParticipants && (
          <Scoreboard
            hideScores={!view.showPlayerScores}
            players={view.players}
            chooserId={chooserId}
            active={activePlayer(phase)}
            nextId={question?.nextId ?? null}
            deltas={question ? questionDeltas(question.results) : phase.kind === 'final' ? finalDeltas(phase.revealed) : undefined}
          />
        )}
      </main>
    </MotionConfig>
  );
}
