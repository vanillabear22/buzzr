import { Check, Clock, Users, X } from 'lucide-react';
import { m } from '@/i18n';
import type { PlayerPhaseView, PlayerPublic, PlayerView } from '../../../shared/game/index.ts';
import { BuzzButton } from '@/features/buzzer/BuzzButton';
import { useScoreResult } from '@/features/buzzer/score-result';
import { ScoreStrip } from '@/features/buzzer/ScoreStrip';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { formatDelta, formatScore, roundOverline, roundTitle } from '@/lib/format';
import { placeOf } from '@/lib/ranking';
import { playerBg, playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';
import { awaitRevealText } from '@/features/question/await-reveal';
import { PhoneHeader } from './PhoneHeader.tsx';
import { StageActions } from './StageActions.tsx';

type Phase<K extends PlayerPhaseView['kind']> = Extract<PlayerPhaseView, { kind: K }>;

/** Телефон во время игры: весь экран в цвете игрока, одна главная кнопка. */
export function PlayerGame({ view }: { view: PlayerView }) {
  const { me, players, phase } = view;
  const nameOf = (id: string | null) => players.find((player) => player.id === id)?.name ?? '';

  if (phase.kind === 'question') {
    return (
      <main className={cn('flex h-dvh flex-col overflow-hidden text-ink', playerBg(me.color))}>
        <div className="mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col">
          <QuestionBody phase={phase} view={view} nameOf={nameOf} />
        </div>
      </main>
    );
  }

  return (
    <main className={cn('mx-auto flex h-dvh flex-col gap-3 overflow-y-auto px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-ink sm:px-[max(1rem,calc((100%_-_32rem)/2))]', playerBg(me.color))}>
      {(view.showPlayerScores || phase.kind === 'finished') && <ScoreStrip me={me} players={players} />}
      <div className="flex flex-1 flex-col gap-3">
        {phase.kind === 'roundIntro' && <RoundIntroBody phase={phase} />}
        {phase.kind === 'board' && <BoardBody phase={phase} chooser={nameOf(phase.chooserId)} />}
        {phase.kind === 'final' && <StageActions key={phase.step.kind} phase={phase} players={players} />}
        {phase.kind === 'finished' && <FinishedBody view={view} />}
      </div>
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
  // вопрос называют вслух, ячейку выбирает ведущий
  return (
    <p className="my-auto text-3xl leading-tight font-bold break-words" role="status">
      {phase.myTurn ? m.play_your_turn_pick() : chooser ? m.play_chooser({ name: chooser }) : m.play_choosing()}
    </p>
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

/** Вопрос на телефоне (Phone-*): сверху текст, снизу кнопка на полэкрана или ответ. */
function QuestionBody({ phase, view, nameOf }: QuestionBodyProps) {
  const { me, players } = view;
  const countdown = useCountdown(phase.timer);
  const scoreResult = useScoreResult(phase.results, me.id);
  const step = phase.step.kind;
  const revealed = step === 'reveal';
  const special = step === 'secretGive' || step === 'secretPrice' || step === 'stake';
  const answerer = phase.answeringId && phase.answeringId !== me.id ? players.find((p) => p.id === phase.answeringId) : undefined;
  const header = (
    <PhoneHeader
      name={me.name}
      phase={m.common_round_number({ number: phase.round.index + 1 })}
      score={view.showPlayerScores ? me.score : null}
    />
  );

  if (step === 'awaitReveal') {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-5">
        {header}
        <AwaitBody phase={phase} me={me} players={players} />
      </div>
    );
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-[18px] px-5 pt-5 pb-6">
        {header}
        {scoreResult && (
          <p
            role="status"
            className={cn(
              'shrink-0 rounded-xl px-4 py-3 text-center text-2xl font-black motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95',
              scoreResult.kind === 'correct' ? 'bg-ink text-paper' : 'bg-paper text-ink',
            )}
          >
            {scoreResult.text}
          </p>
        )}
        <section
          tabIndex={phase.texts.length > 0 ? 0 : undefined}
          aria-label={m.play_question_text()}
          className="flex min-h-0 flex-1 flex-col justify-center gap-3 overflow-y-auto px-1.5 focus-visible:outline-2 focus-visible:outline-ink"
        >
          {step === 'reading' && (
            <p className="font-title text-sm font-medium">{m.play_theme_price({ theme: phase.themeName, price: formatScore(phase.price) })}</p>
          )}
          {phase.texts.map((text, index) => (
            <p key={index} className={cn('leading-[1.3] font-medium wrap-anywhere', revealed ? 'text-xl' : 'text-[26px]')}>{text}</p>
          ))}
        </section>
        {special && <StageActions phase={phase} players={players} />}
        {phase.solo && !special && !revealed && (
          <p className="text-center text-4xl font-black" role="status">
            {phase.solo.playerId === me.id ? m.play_answer_now() : m.play_answering({ name: nameOf(phase.solo.playerId) })}
          </p>
        )}
      </div>
      {revealed ? (
        <section role="status" className="flex h-[50dvh] min-h-64 shrink-0 flex-col items-center justify-center gap-3.5 rounded-t-[44px] bg-ink p-8 text-center">
          <span className={cn('flex size-11 items-center justify-center rounded-full bg-current/16', playerText(me.color))}>
            <Check
              role="img"
              aria-label={phase.questionType === 'secretNoQuestion' ? m.play_secret_no_question() : m.play_correct_answer()}
              strokeWidth={3}
              className="size-6"
            />
          </span>
          <p className="font-title text-4xl leading-[1.15] font-bold wrap-anywhere text-paper">
            {phase.questionType === 'secretNoQuestion' && phase.solo ? `${nameOf(phase.solo.playerId)} +${phase.solo.win}` : phase.answers?.join(', ')}
          </p>
        </section>
      ) : (
        !special && !phase.solo && <BuzzButton state={phase.button} color={me.color} answerer={answerer} countdown={countdown} />
      )}
    </>
  );
}

/** Итог перед показом ответа (Phone-Wait-*): свой вердикт крупно, чужой — аватар и имя. */
function AwaitBody({ phase, me, players }: { phase: Phase<'question'>; me: PlayerPublic; players: readonly PlayerPublic[] }) {
  const reason = phase.step.reason;
  const last = phase.results.at(-1);
  const player = players.find((p) => p.id === last?.playerId);
  const center = 'flex flex-1 flex-col items-center justify-center gap-4 text-center';

  if ((reason === 'correct' || reason === 'wrong') && last && player) {
    const verdict = awaitRevealText(reason);
    const delta = last.delta === 0 ? '' : formatDelta(last.delta);
    if (player.id === me.id) {
      const Icon = reason === 'correct' ? Check : X;
      return (
        <div role="status" aria-label={delta ? `${verdict}, ${delta}` : verdict} className={cn(center, 'gap-3.5')}>
          <span aria-hidden="true" className={cn('flex size-22 items-center justify-center rounded-full bg-ink', playerText(me.color))}>
            <Icon strokeWidth={2.6} className="size-11" />
          </span>
          <p aria-hidden="true" className="font-title text-[clamp(3.5rem,24vw,6rem)] leading-none font-bold">{delta || verdict}</p>
          {delta && <p aria-hidden="true" className="text-xl font-medium">{verdict}</p>}
        </div>
      );
    }
    const text = (reason === 'correct' ? m.game_verdict_correct_name : m.game_verdict_wrong_name)({ name: player.name });
    return (
      <div role="status" className={center}>
        <PlayerAvatar name={player.name} color={player.color} className="size-16 text-[26px]" />
        <p className="font-title text-2xl font-bold wrap-anywhere">
          {text} {delta && <span className="font-mono">{delta}</span>}
        </p>
      </div>
    );
  }

  if (reason === 'allWrong') {
    const answered = [...new Set(phase.results.map((result) => result.playerId))].flatMap((id) => players.filter((p) => p.id === id));
    return (
      <div role="status" className={cn(center, 'gap-[18px]')}>
        <span aria-hidden="true" className="flex size-22 items-center justify-center rounded-full bg-ink/12">
          <Users strokeWidth={1.8} className="size-11" />
        </span>
        <p className="font-title text-[40px] leading-[1.1] font-bold">{awaitRevealText(reason)}</p>
        <ul aria-hidden="true" className="flex flex-wrap justify-center gap-2.5">
          {answered.map((p) => (
            <li key={p.id}>
              <PlayerAvatar name={p.name} color={p.color} inverted={p.id === me.id} className="size-10 text-[17px]" />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div role="status" className={center}>
      <Clock aria-hidden="true" strokeWidth={1.8} className="size-12" />
      <p className="font-title text-[30px] font-bold">{awaitRevealText(reason)}</p>
    </div>
  );
}
