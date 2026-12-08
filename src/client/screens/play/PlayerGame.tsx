import { m } from '@/i18n';
import type { PlayerPhaseView, PlayerView } from '../../../shared/game/index.ts';
import { BuzzButton } from '@/features/buzzer/BuzzButton';
import { PickBoard } from '@/features/buzzer/PickBoard';
import { useScoreResult } from '@/features/buzzer/score-result';
import { ScoreStrip } from '@/features/buzzer/ScoreStrip';
import { TimerBar } from '@/features/buzzer/TimerBar';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { formatScore, roundOverline, roundTitle } from '@/lib/format';
import { placeOf } from '@/lib/ranking';
import { playerBg } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { awaitRevealText } from '@/features/question/await-reveal';
import { StageActions } from './StageActions.tsx';

type Phase<K extends PlayerPhaseView['kind']> = Extract<PlayerPhaseView, { kind: K }>;

/** Телефон во время игры: весь экран в цвете игрока, одна главная кнопка. */
export function PlayerGame({ view }: { view: PlayerView }) {
  const { me, players, phase } = view;
  const nameOf = (id: string | null) => players.find((player) => player.id === id)?.name ?? '';

  return (
    <main className={cn('mx-auto flex h-dvh flex-col gap-3 overflow-y-auto px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-ink sm:px-[max(1rem,calc((100%_-_32rem)/2))]', playerBg(me.color))}>
      {phase.kind === 'question' ? (
        <QuestionBody phase={phase} view={view} nameOf={nameOf} />
      ) : (
        <>
          {(view.showPlayerScores || phase.kind === 'finished') && <ScoreStrip me={me} players={players} />}
          <div className="flex flex-1 flex-col gap-3">
            {phase.kind === 'roundIntro' && <RoundIntroBody phase={phase} />}
            {phase.kind === 'board' && <BoardBody phase={phase} chooser={nameOf(phase.chooserId)} />}
            {phase.kind === 'final' && <StageActions key={phase.step.kind} phase={phase} players={players} />}
            {phase.kind === 'finished' && <FinishedBody view={view} />}
          </div>
        </>
      )}
    </main>
  );
}

function RoundIntroBody({ phase }: { phase: Phase<'roundIntro'> }) {
  const overline = roundOverline(phase.round.name, phase.round.index);
  return (
    <div className="my-auto" role="status">
      {overline && <p className="text-sm font-medium">{overline}</p>}
      <h1 className="text-4xl leading-tight font-black break-words">{roundTitle(phase.round.name, phase.round.index)}</h1>
    </div>
  );
}

function BoardBody({ phase, chooser }: { phase: Phase<'board'>; chooser: string }) {
  if (!phase.myTurn) {
    return (
      <p className="my-auto text-3xl leading-tight font-bold break-words" role="status">
        {chooser ? m.play_chooser({ name: chooser }) : m.play_choosing()}
      </p>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-black">{m.play_your_turn_pick()}</h1>
      <PickBoard board={phase.board} />
    </>
  );
}

function FinishedBody({ view }: { view: PlayerView }) {
  const place = placeOf(view.players, view.me.id);
  return (
    <div className="my-auto" role="status">
      <p className="text-sm font-medium">{m.play_game_over()}</p>
      <p className="text-5xl leading-tight font-black">{m.play_place({ place })}</p>
      <p className="mt-2 text-xl font-semibold">{m.play_score()} <span className="font-title tabular-nums">{formatScore(view.me.score)}</span></p>
    </div>
  );
}

interface QuestionBodyProps {
  phase: Phase<'question'>;
  view: PlayerView;
  nameOf: (id: string | null) => string;
}

function QuestionBody({ phase, view, nameOf }: QuestionBodyProps) {
  const countdown = useCountdown(phase.timer);
  const scoreResult = useScoreResult(phase.results, view.me.id);
  const revealed = phase.step.kind === 'reveal';
  const lastResult = phase.results.at(-1);
  const answeredBy = phase.step.reason === 'correct' || phase.step.reason === 'wrong' ? nameOf(lastResult?.playerId ?? null) : '';
  const answerer = phase.button === 'closed' && phase.answeringId ? m.play_answering({ name: nameOf(phase.answeringId) }) : undefined;

  return (
    <>
      {view.showPlayerScores && <ScoreStrip me={view.me} players={view.players} />}
      <header className="flex items-baseline justify-between gap-3">
        <h1 className="min-w-0 text-base font-semibold wrap-anywhere">{phase.themeName}</h1>
        <p className="shrink-0 text-sm font-medium">
          {m.play_for()} <span className="font-title text-lg font-bold tabular-nums">{formatScore(phase.price)}</span>
        </p>
      </header>
      <TimerBar countdown={countdown} />
      {scoreResult && (
        <p
          role="status"
          className={cn(
            'rounded-xl px-4 py-3 text-center text-2xl font-black motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95',
            scoreResult.kind === 'correct' ? 'bg-ink text-paper' : 'bg-paper text-ink',
          )}
        >
          {scoreResult.text}
        </p>
      )}
      {phase.texts.length > 0 && (
        <section
          tabIndex={0}
          aria-label={m.play_question_text()}
          className="grid max-h-[22dvh] shrink-0 gap-2 overflow-y-auto rounded-xl bg-paper/35 p-3 text-base leading-snug focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {phase.texts.map((text, index) => <p key={index} className="wrap-anywhere">{text}</p>)}
        </section>
      )}
      {revealed ? (
        <section className="flex flex-1 flex-col items-center justify-center gap-2 text-center" role="status">
          <p className="text-sm font-medium">{phase.questionType === 'secretNoQuestion' ? m.play_secret_no_question() : m.play_correct_answer()}</p>
          <p className="text-4xl leading-tight font-black break-words">
            {phase.questionType === 'secretNoQuestion' && phase.solo ? `${nameOf(phase.solo.playerId)} +${phase.solo.win}` : phase.answers?.join(', ')}
          </p>
        </section>
      ) : phase.step.kind === 'awaitReveal' ? (
        <section className="flex flex-1 flex-col items-center justify-center gap-2 text-center" role="status">
          <p className="text-4xl leading-tight font-black break-words">{awaitRevealText(phase.step.reason)}</p>
          {answeredBy && <p className="text-lg font-medium break-words">{answeredBy}</p>}
        </section>
      ) : ['secretGive', 'secretPrice', 'stake'].includes(phase.step.kind) ? (
        <StageActions phase={phase} players={view.players} />
      ) : phase.solo ? (
        <p className="my-auto text-center text-4xl font-black" role="status">
          {phase.solo.playerId === view.me.id ? m.play_answer_now() : m.play_answering({ name: nameOf(phase.solo.playerId) })}
        </p>
      ) : (
        <BuzzButton state={phase.button} hint={answerer} countdown={countdown} />
      )}
    </>
  );
}
