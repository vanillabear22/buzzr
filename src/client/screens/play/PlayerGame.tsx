import type { PlayerPhaseView, PlayerView } from '../../../shared/game/index.ts';
import { BuzzButton } from '@/features/buzzer/BuzzButton';
import { PickBoard } from '@/features/buzzer/PickBoard';
import { placeOf } from '@/features/buzzer/place';
import { ScoreStrip } from '@/features/buzzer/ScoreStrip';
import { TimerBar } from '@/features/buzzer/TimerBar';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { playerBg } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { StageActions } from './StageActions.tsx';

type Phase<K extends PlayerPhaseView['kind']> = Extract<PlayerPhaseView, { kind: K }>;

/** Телефон во время игры: весь экран в цвете игрока, одна главная кнопка. */
export function PlayerGame({ view }: { view: PlayerView }) {
  const { me, players, phase } = view;
  const nameOf = (id: string | null) => players.find((player) => player.id === id)?.name ?? '';

  return (
    <main className={cn('flex h-dvh flex-col gap-3 overflow-hidden p-4 text-ink', playerBg(me.color))}>
      {phase.kind === 'question' ? (
        <QuestionBody phase={phase} view={view} nameOf={nameOf} />
      ) : (
        <>
          <ScoreStrip me={me} players={players} />
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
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
  return (
    <div className="my-auto" role="status">
      <p className="text-sm font-medium">Раунд {phase.round.index + 1}</p>
      <h1 className="text-4xl leading-tight font-black break-words">{phase.round.name}</h1>
    </div>
  );
}

function BoardBody({ phase, chooser }: { phase: Phase<'board'>; chooser: string }) {
  if (!phase.myTurn) {
    return (
      <p className="my-auto text-3xl leading-tight font-bold break-words" role="status">
        {chooser ? `Выбирает ${chooser}` : 'Выбирают вопрос'}
      </p>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-black">Ваш ход: выберите вопрос</h1>
      <PickBoard board={phase.board} />
    </>
  );
}

function FinishedBody({ view }: { view: PlayerView }) {
  const place = placeOf(view.players, view.me.id);
  return (
    <div className="my-auto" role="status">
      <p className="text-sm font-medium">Игра окончена</p>
      <p className="text-7xl leading-none font-black">{place} место</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">Счёт: {view.me.score}</p>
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
  const revealed = phase.step.kind === 'reveal';
  const answerer = phase.button === 'closed' && phase.answeringId ? `Отвечает ${nameOf(phase.answeringId)}` : undefined;

  return (
    <>
      <ScoreStrip me={view.me} players={view.players} />
      <header className="flex items-baseline justify-between gap-3">
        <h1 className="min-w-0 truncate text-lg font-bold">{phase.themeName}</h1>
        <p className="shrink-0 text-lg font-black tabular-nums">{phase.price}</p>
      </header>
      <TimerBar countdown={countdown} />
      <div className="min-h-0 max-h-[22dvh] shrink-0 overflow-y-auto text-sm leading-snug" tabIndex={0} aria-label="Текст вопроса">
        {phase.texts.map((text, index) => (
          <p key={index} className="mb-1 break-words">
            {text}
          </p>
        ))}
      </div>
      {revealed ? (
        <section className="flex flex-1 flex-col items-center justify-center gap-2 text-center" role="status">
          <p className="text-sm font-medium">{phase.questionType === 'secretNoQuestion' ? 'Кот без вопроса' : 'Правильный ответ'}</p>
          <p className="text-4xl leading-tight font-black break-words">
            {phase.questionType === 'secretNoQuestion' && phase.solo ? `${nameOf(phase.solo.playerId)} +${phase.solo.win}` : phase.answers?.join(', ')}
          </p>
        </section>
      ) : ['secretGive', 'secretPrice', 'stake'].includes(phase.step.kind) ? (
        <StageActions phase={phase} players={view.players} />
      ) : phase.solo ? (
        <p className="my-auto text-center text-4xl font-black" role="status">
          {phase.solo.playerId === view.me.id ? 'Отвечайте!' : `Отвечает ${nameOf(phase.solo.playerId)}`}
        </p>
      ) : (
        <BuzzButton state={phase.button} hint={answerer} countdown={countdown} />
      )}
    </>
  );
}
