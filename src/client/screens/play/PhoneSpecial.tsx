import { useState } from 'react';
import type { PlayerPhaseView, PlayerPublic, PlayerView } from '../../../shared/game/index.ts';
import type { PlayerIntent } from '../../../shared/protocol/index.ts';
import { TimerBar } from '@/features/buzzer/TimerBar';
import { AnswerForm } from '@/features/question/AnswerForm';
import { OptionForm } from '@/features/question/OptionForm';
import { m } from '@/i18n';
import { formatClock } from '@/lib/clock';
import { formatDelta, formatScore } from '@/lib/format';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { playerBg, playerText } from '@/lib/player-colors';
import { priceOptions } from '@/lib/price-options';
import { call } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';

type Question = Extract<PlayerPhaseView, { kind: 'question' }>;
type Send = (intent: PlayerIntent) => void;

const title = 'font-title font-bold leading-[1.1] wrap-anywhere';
const center = 'flex flex-1 flex-col items-center justify-center gap-[18px] text-center';
const chip = 'h-14 flex-1 rounded-[28px] bg-ink/12 text-xl font-semibold disabled:text-ink/45';

function typeLabel(type: Question['questionType']): string {
  if (type === 'stake') return m.play_type_stake();
  if (type === 'noRisk') return m.play_type_no_risk();
  return m.game_cat();
}

function Countdown({ phase }: { phase: Question }) {
  const countdown = useCountdown(phase.timer);
  if (!countdown) return null;
  return (
    <div className="flex w-full items-center gap-3">
      <div className="flex-1"><TimerBar countdown={countdown} /></div>
      <span className="font-mono text-[15px] font-semibold">{formatClock(countdown.remainingMs)}</span>
    </div>
  );
}

/** Чужой ход крупно: аватар, «Аня отдаёт кота» (Sp-Phone-*-Other). */
function OtherTurn({ kicker, player, text, children }: { kicker?: string; player: PlayerPublic | undefined; text: string; children?: React.ReactNode }) {
  return (
    <div role="status" className={center}>
      {kicker && <p className="text-[15px] font-semibold">{kicker}</p>}
      {player && <PlayerAvatar name={player.name} color={player.color} className="size-[140px] text-[60px]" />}
      <p className={cn(title, 'text-[32px]')}>{text}</p>
      {children}
    </div>
  );
}

function GiveSecret({ phase, view, targets, busy, send }: { phase: Question; view: PlayerView; targets: readonly string[]; busy: boolean; send: Send }) {
  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-2.5 px-1.5">
        <p className="text-[15px] font-semibold">{m.game_cat()} · {phase.themeName}</p>
        <h1 className={cn(title, 'text-[34px]')}>{m.game_give_secret()}</h1>
        {!targets.includes(view.me.id) && <p className="text-lg leading-[1.4]">{m.play_cat_not_self()}</p>}
      </div>
      <div className="flex flex-col gap-2">
        {targets.map((id) => {
          const player = view.players.find((p) => p.id === id);
          if (!player) return null;
          return (
            <button key={id} type="button" disabled={busy} onClick={() => send({ type: 'giveSecret', targetId: id })}
              className={cn('flex h-16 items-center gap-3 rounded-3xl px-[18px] text-ink outline-none focus-visible:ring-4 focus-visible:ring-ink', playerBg(player.color))}>
              <PlayerAvatar name={player.name} color={player.color} inverted className="size-9 text-[15px]" />
              <span className="min-w-0 truncate text-xl font-semibold">{player.name}</span>
              <span className="flex-1" />
              {view.showPlayerScores && <span className="font-mono text-base font-semibold">{formatScore(player.score ?? 0)}</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}

function ChoosePrice({ phase, range, color, busy, send }: {
  phase: Question; range: { min: number; max: number; step: number }; color: number; busy: boolean; send: Send;
}) {
  const prices = priceOptions(range);
  const [text, setText] = useState(String(range.min));
  const amount = Number(text);
  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-2.5 px-1.5">
        <p className="text-[15px] font-semibold">{m.play_cat_yours()}</p>
        <h1 className={cn(title, 'text-[40px]')}>{phase.secret?.theme ?? phase.themeName}</h1>
        <p className="text-lg leading-[1.4]">{m.game_choose_price()}</p>
      </div>
      {prices ? (
        <div className="grid grid-cols-2 gap-2.5">
          {prices.map((price, i) => (
            <button key={price} type="button" disabled={busy} onClick={() => send({ type: 'choosePrice', price })}
              className={cn('h-[76px] rounded-[26px] bg-ink font-title text-[26px] font-bold', playerText(color),
                i === prices.length - 1 && prices.length % 2 === 1 && 'col-span-2')}>
              {formatScore(price)}
            </button>
          ))}
        </div>
      ) : (
        <AmountForm label={m.game_price_range({ min: range.min, max: range.max, step: range.step })} min={range.min} max={range.max}
          text={text} setText={setText} color={color} busy={busy} button={m.game_choose()}
          submit={() => send({ type: 'choosePrice', price: amount })} />
      )}
    </>
  );
}

function AmountForm({ label, min, max, text, setText, color, busy, button, submit, children }: {
  label: React.ReactNode; min: number; max: number; text: string; setText: (text: string) => void; color: number;
  busy: boolean; button: string; submit: () => void; children?: React.ReactNode;
}) {
  const amount = Number(text);
  const valid = text !== '' && Number.isInteger(amount) && amount >= min && amount <= max;
  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); if (valid) submit(); }}>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{label}</span>
        <input type="number" inputMode="numeric" min={min} max={max} step={1} required value={text} onChange={(event) => setText(event.target.value)}
          className="h-20 rounded-[26px] bg-ink/10 text-center font-title text-[40px] font-bold outline-none focus-visible:ring-4 focus-visible:ring-ink" />
      </label>
      {children}
      <button type="submit" disabled={busy || !valid}
        className={cn('h-[88px] w-full shrink-0 rounded-full bg-ink text-[22px] font-semibold disabled:opacity-60', playerText(color))}>
        {button}
      </button>
    </form>
  );
}

function Stake({ phase, view, controls, busy, send }: {
  phase: Question; view: PlayerView; controls: Extract<Question['controls'], { kind: 'stake' }>; busy: boolean; send: Send;
}) {
  const bid = phase.auction?.bid;
  const bidder = view.players.find((p) => p.id === bid?.playerId);
  const [text, setText] = useState(String(controls.minRaise));
  const canRaise = controls.minRaise <= controls.max;
  const extra = (
    <div className="flex gap-2.5">
      <button type="button" className={chip} disabled={busy || !controls.canPass} onClick={() => send({ type: 'stake', bid: { kind: 'pass' } })}>
        {m.game_pass()}
      </button>
      {controls.canAllIn && (
        <button type="button" className={chip} disabled={busy} onClick={() => send({ type: 'stake', bid: { kind: 'allIn' } })}>
          {m.game_all_in()} · {formatScore(view.me.score)}
        </button>
      )}
    </div>
  );
  return (
    <>
      <div className="flex flex-col gap-2.5 px-1.5 pt-1">
        <p className="text-[15px] font-semibold">{m.play_auction_my_turn({ price: formatScore(phase.price) })}</p>
        {bid && bidder ? (
          <p className="flex items-center gap-2.5">
            <span className="text-lg">{m.play_auction_bid_now()}</span>
            <PlayerAvatar name={bidder.name} color={bidder.color} className="size-7 text-xs" />
            <span className="font-title text-[26px] font-bold">{bidder.name} · {formatScore(bid.amount)}</span>
          </p>
        ) : (
          <h1 className={cn(title, 'text-3xl')}>{m.play_auction_first()}</h1>
        )}
        <Countdown phase={phase} />
      </div>
      <div className="flex-1" />
      {canRaise ? (
        <AmountForm
          label={<>{m.game_stake_label()} <span className="font-normal">· {m.play_auction_range({ min: formatScore(controls.minRaise), max: formatScore(controls.max) })}</span></>}
          min={controls.minRaise} max={controls.max} text={text} setText={setText} color={view.me.color} busy={busy}
          button={m.game_stake_place()} submit={() => send({ type: 'stake', bid: { kind: 'raise', amount: Number(text) } })}
        >
          {extra}
        </AmountForm>
      ) : extra}
    </>
  );
}

/**
 * Особые шаги на телефоне (Sp-Phone-*): выбор варианта, ответ в групповом вопросе, кот в мешке, торги, ответ одного игрока, кот без вопроса.
 * `null` — обычный экран вопроса.
 */
export function PhoneSpecial({ phase, view }: { phase: Question; view: PlayerView }) {
  const { run, busy, error } = useAsyncAction();
  const send: Send = (intent) => void run(() => call('player:action', intent));
  const { me, players } = view;
  const byId = (id: string | null | undefined) => players.find((p) => p.id === id);
  const step = phase.step.kind;
  const { controls } = phase;
  let body: React.ReactNode = null;

  if (controls.kind === 'chooseOption') {
    body = (
      <OptionForm options={controls.options} unavailable={phase.results.flatMap(({ answer }) => answer ?? [])}
        color={me.color} busy={busy} button={m.play_answer()} onSubmit={(label) => send({ type: 'chooseOption', label })}>
        <p className="text-[15px] font-semibold">{m.play_theme_price({ theme: phase.themeName, price: formatScore(phase.price) })}</p>
        {phase.texts.map((text, i) => <p key={i} className="text-[21px] leading-[1.32] font-medium wrap-anywhere">{text}</p>)}
        <Countdown phase={phase} />
      </OptionForm>
    );
  } else if (controls.kind === 'groupAnswer') {
    body = (
      <AnswerForm heading={m.play_theme_price({ theme: phase.themeName, price: formatScore(phase.price) })} texts={phase.texts}
        options={controls.options} answer={phase.me?.answer ?? null} answerText={phase.me?.answerText ?? null} color={me.color} busy={busy}
        countdown={<Countdown phase={phase} />} onSubmit={(text) => send({ type: 'groupAnswer', text })} />
    );
  } else if (step === 'secretGive') {
    body = controls.kind === 'giveSecret'
      ? <GiveSecret phase={phase} view={view} targets={controls.targets} busy={busy} send={send} />
      : <OtherTurn kicker={`${m.game_cat()} · ${phase.themeName}`} player={byId(phase.chooserId)} text={m.game_cat_gives({ name: byId(phase.chooserId)?.name ?? '' })} />;
  } else if (step === 'secretPrice') {
    const receiver = byId(phase.secret?.targetId);
    body = controls.kind === 'choosePrice'
      ? <ChoosePrice phase={phase} range={controls.range} color={me.color} busy={busy} send={send} />
      : <OtherTurn kicker={`${m.game_cat()} · ${phase.themeName}`} player={receiver} text={`${receiver?.name ?? ''} ${m.game_cat_chooses_price()}`} />;
  } else if (step === 'stake' && phase.auction) {
    const bid = phase.auction.bid;
    const bidder = byId(bid?.playerId);
    body = controls.kind === 'stake'
      ? <Stake key={controls.minRaise} phase={phase} view={view} controls={controls} busy={busy} send={send} />
      : (
        <OtherTurn kicker={m.play_auction_nominal({ price: formatScore(phase.price) })} player={byId(phase.auction.turnId)}
          text={m.play_answering_turn({ name: byId(phase.auction.turnId)?.name ?? '' })}>
          {bid && bidder && (
            <p className="flex items-center gap-2 text-lg">
              {m.play_auction_bid()}
              <PlayerAvatar name={bidder.name} color={bidder.color} className="size-6 text-[10px]" />
              {bidder.name} · <span className="font-mono font-semibold">{formatScore(bid.amount)}</span>
            </p>
          )}
          <div className="w-[220px]"><Countdown phase={phase} /></div>
        </OtherTurn>
      );
  } else if (step === 'answering' && phase.solo) {
    const stake = <p className="text-[22px]">{m.play_at_stake()} <span className="font-mono font-semibold">{formatScore(phase.solo.win)}</span></p>;
    body = phase.solo.playerId === me.id ? (
      <div role="status" className="flex flex-1 flex-col justify-center gap-4 px-1.5">
        <p className="text-[15px] font-semibold">{typeLabel(phase.questionType)} · {phase.themeName}</p>
        <h1 className={cn(title, 'text-[60px]')}>{m.play_answer_now()}</h1>
        {stake}
        <p className="mt-3 text-base leading-[1.45]">{m.play_solo_hint()}</p>
      </div>
    ) : (
      <OtherTurn player={byId(phase.solo.playerId)} text={m.play_answering({ name: byId(phase.solo.playerId)?.name ?? '' })}>{stake}</OtherTurn>
    );
  } else if (step === 'reveal' && phase.questionType === 'secretNoQuestion' && phase.solo) {
    const winner = byId(phase.solo.playerId);
    const delta = formatDelta(phase.solo.win);
    body = phase.solo.playerId === me.id ? (
      <div role="status" className="flex flex-1 flex-col items-center justify-center gap-3">
        <p className="font-title text-[clamp(4rem,27vw,6.5rem)] leading-none font-bold">{delta}</p>
        <p className="text-lg font-medium">{m.play_secret_no_question()}</p>
      </div>
    ) : (
      <OtherTurn kicker={m.play_secret_no_question()} player={winner} text={`${winner?.name ?? ''} ${delta}`} />
    );
  }

  if (!body) return null;
  return (
    <>
      {error && <p role="alert" className="rounded-xl bg-ink px-4 py-3 text-paper">{error}</p>}
      {body}
    </>
  );
}
