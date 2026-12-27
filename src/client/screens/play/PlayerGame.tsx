import { Check, Clock, LayoutGrid, Users, X } from 'lucide-react';
import { m } from '@/i18n';
import type { PlayerPhaseView, PlayerPublic, PlayerView } from '../../../shared/game/index.ts';
import { PhoneBoard } from '@/features/board/PhoneBoard';
import { BuzzButton } from '@/features/buzzer/BuzzButton';
import { PhoneCountdown } from '@/features/buzzer/TimerBar';
import { describeScoreResult, useScoreResult } from '@/features/buzzer/score-result';
import { PhoneScoreList } from '@/features/scoreboard/PhoneScoreList';
import { SayToHost } from '@/features/talk/SayToHost';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { formatDelta, formatScore, roundOverline, roundTitle, sizeByLength } from '@/lib/format';
import { placeOf, sortStandings } from '@/lib/ranking';
import { playerBg, playerText } from '@/lib/player-colors';
import { call } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { FitBox } from '@/ui/fit-box';
import { PlayerAvatar } from '@/ui/player-avatar';
import { StarRating } from '@/ui/star-rating';
import { awaitRevealText } from '@/features/question/await-reveal';
import { HostGoneNote } from '@/features/lobby/HostGone';
import { PhoneSpecial } from './PhoneSpecial.tsx';
import { StageActions, StakeResult } from './StageActions.tsx';

type Phase<K extends PlayerPhaseView['kind']> = Extract<PlayerPhaseView, { kind: K }>;

/** Телефон во время игры: весь экран в цвете игрока, одна главная кнопка. С ИИ-ведущим сверху — строка для разговора. */
export function PlayerGame({ view }: { view: PlayerView }) {
  const { run, busy, error } = useAsyncAction();
  return (
    <div className={cn('flex h-dvh flex-col text-ink', playerBg(view.me.color))}>
      {view.say && (
        <div className="mx-auto w-full max-w-lg shrink-0 px-5 pt-3">
          <SayToHost say={view.say} busy={busy} error={error} onSay={async (text) => (await run(() => call('player:say', { text }))).ok} />
        </div>
      )}
      <GameBody view={view} />
    </div>
  );
}

function GameBody({ view }: { view: PlayerView }) {
  const { me, players, phase } = view;
  const nameOf = (id: string | null) => players.find((player) => player.id === id)?.name ?? '';

  if (phase.kind === 'question') {
    return (
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col">
          <QuestionBody phase={phase} view={view} nameOf={nameOf} />
        </div>
      </main>
    );
  }

  if (phase.kind === 'final') {
    return (
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col gap-4">
          <GameScore view={view} />
          <StageActions key={phase.step.kind} phase={phase} view={view} />
        </div>
      </main>
    );
  }

  const finished = phase.kind === 'finished';
  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex w-full max-w-[430px] flex-1 flex-col gap-4">
        {!finished && <GameScore view={view} showAll />}
        <div role="status" className="flex flex-1 flex-col justify-center gap-2.5 px-1.5">
          {phase.kind === 'roundIntro' && <RoundIntroBody phase={phase} />}
          {phase.kind === 'board' && <BoardBody phase={phase} view={view} />}
          {finished && <FinishedBody view={view} />}
        </div>
        {finished && (
          <PhoneScoreList
            header={m.play_final_score()}
            rows={sortStandings(players)
              .map(({ player, rank }) => ({ player, score: formatScore(player.score ?? 0), place: rank }))}
            meId={me.id}
          />
        )}
        {finished && view.rating && <PhoneRating mine={view.rating.mine} />}
      </div>
    </main>
  );
}

/** Оценка пакета в итогах законченной партии: видна только своя. */
function PhoneRating({ mine }: { mine: number | null }) {
  const { run, error } = useAsyncAction();
  return (
    <section className="flex flex-col items-center gap-2 py-2">
      <h2 className="font-title text-lg font-bold">{m.common_rate_pack()}</h2>
      <StarRating label={m.common_rate_pack()} value={mine} starClassName="size-11"
        onChange={(stars) => void run(() => call('player:action', { type: 'rate', stars }))} />
      {error && <p role="alert" className="font-semibold">{error}</p>}
    </section>
  );
}

function GameScore({ view, showAll = false }: { view: PlayerView; showAll?: boolean }) {
  if (!view.showPlayerScores) return null;
  const players = showAll ? sortStandings(view.players).map(({ player }) => player) : [view.me];
  return (
    <PhoneScoreList
      header={m.common_score()}
      rows={players.map((player) => ({ player, score: formatScore(player.score ?? 0) }))}
      meId={view.me.id}
      showHeading={false}
    />
  );
}

/** Заставка раунда (Phone-Round). */
function RoundIntroBody({ phase }: { phase: Phase<'roundIntro'> }) {
  const overline = roundOverline(phase.round.name, phase.round.index);
  return (
    <>
      {overline && <p className="font-title text-sm font-medium tracking-[0.14em] uppercase">{overline}</p>}
      <h1 className="font-title text-[46px] leading-none font-bold wrap-anywhere">{roundTitle(phase.round.name, phase.round.index)}</h1>
    </>
  );
}

/** Табло (Phone-Board, Phone-Board-MyTurn): вопрос называют вслух, ячейку выбирает ведущий; при автоведущем — сам игрок. */
function BoardBody({ phase, view }: { phase: Phase<'board'>; view: PlayerView }) {
  const { run, busy, error } = useAsyncAction();
  const { players, me: { color } } = view;
  if (phase.myTurn && view.hostMode === 'auto') {
    return (
      <>
        <h1 className="font-title text-[30px] leading-[1.1] font-bold">{m.play_pick_question()}</h1>
        <PhoneCountdown timer={phase.timer} />
        {error && <p role="alert" className="font-semibold">{error}</p>}
        <PhoneBoard board={phase.board} color={color} busy={busy}
          onPick={(themeIndex, questionIndex) => void run(() => call('player:action', { type: 'pick', themeIndex, questionIndex }))} />
      </>
    );
  }
  if (phase.myTurn) {
    return (
      <>
        <span className="flex size-[72px] items-center justify-center rounded-full bg-ink">
          <LayoutGrid aria-hidden="true" className={cn('size-[34px]', playerText(color))} />
        </span>
        <h1 className="mt-1 font-title text-[52px] leading-[1.05] font-bold">{m.play_your_turn()}</h1>
        <p className="text-2xl leading-[1.3] font-medium">{m.play_your_turn_pick()}</p>
      </>
    );
  }
  const chooser = players.find((player) => player.id === phase.chooserId);
  if (!chooser) return <p className="font-title text-[32px] leading-tight font-bold">{m.play_choosing()}</p>;
  return (
    <div className="flex flex-col items-center gap-[18px]">
      <div role="img" aria-label={m.common_choosing_name({ name: chooser.name })} className="flex max-w-full flex-col items-center gap-[18px]">
        <span className="relative inline-flex">
          <PlayerAvatar name={chooser.name} color={chooser.color} className="size-[150px] text-[64px]" />
          <span className="absolute right-[-6px] bottom-1 flex size-[52px] items-center justify-center rounded-full bg-ink">
            <LayoutGrid aria-hidden="true" className={cn('size-[26px]', playerText(color))} />
          </span>
        </span>
        <span className="max-w-full font-title text-[40px] font-bold wrap-anywhere">{chooser.name}</span>
      </div>
      <div className="w-[220px]"><PhoneCountdown timer={phase.timer} /></div>
    </div>
  );
}

/** Итоги (Phone-End): своё место крупно и очки. */
function FinishedBody({ view }: { view: PlayerView }) {
  return (
    <>
      <p className="text-lg font-medium">{m.play_game_over()}</p>
      <p className="font-title text-8xl leading-none font-bold">{placeOf(view.players, view.me.id)}</p>
      <p className="font-title text-[32px] font-bold">{m.play_place_word()}</p>
      <p className="mt-2 font-mono text-[22px] font-semibold">{m.play_points({ count: Math.abs(view.me.score), score: formatScore(view.me.score) })}</p>
    </>
  );
}

interface QuestionBodyProps {
  phase: Phase<'question'>;
  view: PlayerView;
  nameOf: (id: string | null) => string;
}

/** Вопрос на телефоне (Phone-*): сверху тема, цена и текст (без текста — тема и цена крупно), снизу кнопка на полэкрана или ответ. */
function QuestionBody({ phase, view, nameOf }: QuestionBodyProps) {
  const { me, players } = view;
  const countdown = useCountdown(phase.timer);
  const flash = useScoreResult(phase.results, me.id);
  const step = phase.step.kind;
  const revealed = step === 'reveal';
  // в групповом вопросе вердикт приходит вместе с показом ответа: плашка остаётся
  const mine = phase.group ? phase.results.find((result) => result.playerId === me.id) : undefined;
  const scoreResult = mine ? describeScoreResult(mine) : flash;
  const writing = phase.controls.kind === 'groupStake' || phase.controls.kind === 'groupAnswer';
  const special = step === 'secretGive' || step === 'secretPrice' || step === 'stake';
  const answerer = phase.answeringId && phase.answeringId !== me.id ? players.find((p) => p.id === phase.answeringId) : undefined;
  const score = <GameScore view={view} />;

  if (phase.answerText !== null) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-5">
        {score}
        <CheckingBody name={answerer?.name} answer={phase.answerText} />
      </div>
    );
  }

  const soloScreen = (step === 'answering' || (revealed && phase.questionType === 'secretNoQuestion')) && phase.solo;
  if (special || soloScreen || phase.controls.kind === 'chooseOption' || phase.controls.kind === 'submitAnswer' || writing) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {score}
        {!view.hostConnected && !writing && <HostGoneNote />}
        {/* без ведущего ход кота и аукциона и выбор варианта ждут его: fieldset гасит все кнопки разом; тайная ставка и письменный ответ принимаются */}
        <fieldset disabled={!view.hostConnected && !writing} className="contents">
          <PhoneSpecial phase={phase} view={view} />
        </fieldset>
      </div>
    );
  }

  if ((step === 'groupJudge' || step === 'groupReveal') && phase.me && phase.me.stake !== null) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {score}
        <StakeResult stake={phase.me.stake} answer={phase.me.answerText} correct={mine?.correct ?? null} answers={phase.answers} me={me} />
      </div>
    );
  }

  if (step === 'groupJudge' && phase.me) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-5">
        {score}
        <CheckingBody answer={phase.me.answerText} />
      </div>
    );
  }

  if (step === 'awaitReveal') {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-5">
        {score}
        <AwaitBody phase={phase} me={me} players={players} />
      </div>
    );
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-[18px] px-5 pt-5 pb-6">
        {score}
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
        {phase.texts.length === 0 ? (
          <FitBox maxHeight={0.3} maxWidth={0.13} className="flex-1 items-center gap-[0.3em] text-center font-title font-bold">
            <p className="max-w-full leading-[1.1] text-balance">{phase.themeName}</p>
            <p className="leading-none tabular-nums">{formatScore(phase.price)}</p>
          </FitBox>
        ) : (
          <section
            tabIndex={0}
            aria-label={m.play_question_text()}
            className="flex min-h-0 flex-1 flex-col justify-center-safe gap-3 overflow-y-auto px-1.5 text-center focus-visible:outline-2 focus-visible:outline-ink"
          >
            <p className="font-title text-lg leading-tight font-medium wrap-anywhere">{m.play_theme_price({ theme: phase.themeName, price: formatScore(phase.price) })}</p>
            {phase.texts.map((text, index) => (
              <p key={index} className={cn('leading-[1.3] font-medium wrap-anywhere', revealed ? 'text-xl' : 'text-[26px]')}>{text}</p>
            ))}
          </section>
        )}
        {phase.group && !revealed && (
          <p className="text-center text-3xl font-black" role="status">{phase.me ? m.common_all_answer() : m.play_not_in_group()}</p>
        )}
        {phase.solo && !revealed && (
          <p className="text-center text-4xl font-black" role="status">
            {phase.solo.playerId === me.id ? m.play_answer_now() : m.play_answering({ name: nameOf(phase.solo.playerId) })}
          </p>
        )}
      </div>
      {revealed ? (
        <section role="status" className="flex h-[50dvh] min-h-64 shrink-0 flex-col items-center justify-center-safe overflow-y-auto rounded-t-[44px] bg-ink p-8 text-center">
          <p className={cn('font-title leading-[1.15] font-bold wrap-break-word text-paper', sizeByLength(phase.answers?.join(', ') ?? '', [30, 70, 140], ['text-4xl', 'text-2xl', 'text-xl', 'text-lg']))}>
            <span className="sr-only">{m.common_correct_answer()}{' '}</span>
            {phase.answers?.join(', ')}
          </p>
        </section>
      ) : (
        !phase.solo && !phase.group && <BuzzButton state={phase.button} color={me.color} answerer={answerer} countdown={countdown} hostConnected={view.hostConnected} reading={step === 'reading'} />
      )}
    </>
  );
}

/** Письменный ответ проверяют: свой или, с именем, чужой. */
function CheckingBody({ name, answer }: { name?: string | undefined; answer: string | null }) {
  return (
    <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
      <Clock aria-hidden="true" strokeWidth={1.8} className="size-12" />
      <p className="font-title text-[30px] font-bold">{m.common_checking()}</p>
      {name && <p className="text-lg font-semibold wrap-anywhere">{name}</p>}
      <p className="text-xl font-medium wrap-anywhere">{answer || m.common_no_answer()}</p>
    </div>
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
    const text = (reason === 'correct' ? m.common_correct_name : m.common_wrong_name)({ name: player.name });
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
