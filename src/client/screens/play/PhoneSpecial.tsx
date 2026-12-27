import type { PlayerPhaseView, PlayerPublic, PlayerView } from '../../../shared/game/index.ts';
import type { PlayerIntent } from '../../../shared/protocol/index.ts';
import { CatPrice } from '@/features/bids/SpecialStage';
import { AmountForm, SecretStake, StakeForm } from '@/features/bids/StakeForm';
import { PhoneCountdown } from '@/features/buzzer/TimerBar';
import { AnswerForm } from '@/features/question/AnswerForm';
import { OptionForm } from '@/features/question/OptionForm';
import { m } from '@/i18n';
import { formatDelta, formatScore, questionTypeLabel } from '@/lib/format';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { playerBg, playerText } from '@/lib/player-colors';
import { priceOptions } from '@/lib/price-options';
import { call } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';

type Question = Extract<PlayerPhaseView, { kind: 'question' }>;
type Send = (intent: PlayerIntent) => void;

const title = 'font-title font-bold leading-[1.1] wrap-anywhere';
const center = 'flex flex-1 flex-col items-center justify-center gap-[18px] text-center';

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
        <p className="text-[15px] font-semibold">{questionTypeLabel(phase.questionType)} · {phase.themeName}</p>
        <h1 className={cn(title, 'text-[34px]')}>{m.game_give_secret()}</h1>
        {phase.secret?.range && <CatPrice range={phase.secret.range} className="text-lg" />}
        {!targets.includes(view.me.id) && <p className="text-lg leading-[1.4]">{m.play_cat_not_self()}</p>}
        <PhoneCountdown timer={phase.timer} />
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
  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-2.5 px-1.5">
        <p className="text-[15px] font-semibold">{m.play_cat_yours()}</p>
        <h1 className={cn(title, 'text-[40px]')}>{phase.secret?.theme ?? phase.themeName}</h1>
        <p className="text-lg leading-[1.4]">{m.common_choose_price()}</p>
        <PhoneCountdown timer={phase.timer} />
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
          color={color} busy={busy} button={m.common_pick()} onSubmit={(price) => send({ type: 'choosePrice', price })} />
      )}
    </>
  );
}

function Stake({ phase, view, controls, busy, send }: {
  phase: Question; view: PlayerView; controls: Extract<Question['controls'], { kind: 'stake' }>; busy: boolean; send: Send;
}) {
  const bid = phase.auction?.bid;
  const bidder = view.players.find((p) => p.id === bid?.playerId);
  return (
    <>
      <div className="flex flex-col gap-2.5 px-1.5 pt-1">
        <p className="text-[15px] font-semibold">{m.play_auction_my_turn({ type: questionTypeLabel('stake'), price: formatScore(phase.price) })}</p>
        {bid && bidder ? (
          <p className="flex items-center gap-2.5">
            <span className="text-lg">{m.common_current_bid()}</span>
            <PlayerAvatar name={bidder.name} color={bidder.color} className="size-7 text-xs" />
            <span className="font-title text-[26px] font-bold">{bidder.name} · {formatScore(bid.amount)}</span>
          </p>
        ) : (
          <h1 className={cn(title, 'text-3xl')}>{m.play_auction_first()}</h1>
        )}
        <PhoneCountdown timer={phase.timer} />
      </div>
      <div className="flex-1" />
      <StakeForm min={controls.minRaise} max={controls.max} color={view.me.color} busy={busy}
        onStake={(amount) => send({ type: 'stake', bid: { kind: 'raise', amount } })}
        pass={{ disabled: !controls.canPass, onClick: () => send({ type: 'stake', bid: { kind: 'pass' } }) }}
        allIn={controls.canAllIn ? { amount: view.me.score, onClick: () => send({ type: 'stake', bid: { kind: 'allIn' } }) } : null} />
    </>
  );
}

/**
 * Особые шаги на телефоне (Sp-Phone-*): выбор варианта, ставка и ответ в групповом вопросе, кот в мешке, торги, ответ одного игрока, кот без вопроса.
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
        <PhoneCountdown timer={phase.timer} />
      </OptionForm>
    );
  } else if (controls.kind === 'submitAnswer') {
    body = (
      <AnswerForm heading={m.play_theme_price({ theme: phase.themeName, price: formatScore(phase.price) })} texts={phase.texts} options={[]}
        answer={null} answerText={null} color={me.color} busy={busy} countdown={<PhoneCountdown timer={phase.timer} />} autoSend={phase.timer}
        onSubmit={(text) => send({ type: 'submitAnswer', text })} />
    );
  } else if (controls.kind === 'groupStake') {
    body = (
      <SecretStake kicker={m.play_stake_all_price({ type: questionTypeLabel('stakeAll'), price: formatScore(phase.price) })} themeName={phase.themeName} stake={phase.me?.stake ?? null}
        min={controls.min} max={controls.max} color={me.color} busy={busy} countdown={<PhoneCountdown timer={phase.timer} />}
        onStake={(amount) => send({ type: 'groupStake', amount })} />
    );
  } else if (controls.kind === 'groupAnswer') {
    body = (
      <AnswerForm texts={phase.texts} heading={phase.me?.stake == null
        ? m.play_theme_price({ theme: phase.themeName, price: formatScore(phase.price) })
        : `${phase.themeName} · ${m.common_stake_value({ stake: formatScore(phase.me.stake) })}`}
        options={controls.options} answer={phase.me?.answer ?? null} answerText={phase.me?.answerText ?? null} color={me.color} busy={busy}
        countdown={<PhoneCountdown timer={phase.timer} />} onSubmit={(text) => send({ type: 'groupAnswer', text })} />
    );
  } else if (step === 'secretGive') {
    body = controls.kind === 'giveSecret'
      ? <GiveSecret phase={phase} view={view} targets={controls.targets} busy={busy} send={send} />
      : <OtherTurn kicker={`${questionTypeLabel(phase.questionType)} · ${phase.themeName}`} player={byId(phase.chooserId)} text={m.game_cat_gives({ name: byId(phase.chooserId)?.name ?? '' })}>
          {phase.secret?.range && <CatPrice range={phase.secret.range} className="text-lg" />}
          <div className="w-[220px]"><PhoneCountdown timer={phase.timer} /></div>
        </OtherTurn>;
  } else if (step === 'secretPrice') {
    const receiver = byId(phase.secret?.targetId);
    body = controls.kind === 'choosePrice'
      ? <ChoosePrice phase={phase} range={controls.range} color={me.color} busy={busy} send={send} />
      : <OtherTurn kicker={`${questionTypeLabel(phase.questionType)} · ${phase.themeName}`} player={receiver} text={`${receiver?.name ?? ''} ${m.game_cat_chooses_price()}`}>
          <div className="w-[220px]"><PhoneCountdown timer={phase.timer} /></div>
        </OtherTurn>;
  } else if (step === 'stake' && phase.auction) {
    const bid = phase.auction.bid;
    const bidder = byId(bid?.playerId);
    body = controls.kind === 'stake'
      ? <Stake key={controls.minRaise} phase={phase} view={view} controls={controls} busy={busy} send={send} />
      : (
        <OtherTurn kicker={m.play_auction_nominal({ type: questionTypeLabel('stake'), price: formatScore(phase.price) })} player={byId(phase.auction.turnId)}
          text={m.play_answering_turn({ name: byId(phase.auction.turnId)?.name ?? '' })}>
          {bid && bidder && (
            <p className="flex items-center gap-2 text-lg">
              {m.common_stake().toLowerCase()}
              <PlayerAvatar name={bidder.name} color={bidder.color} className="size-6 text-[10px]" />
              {bidder.name} · <span className="font-mono font-semibold">{formatScore(bid.amount)}</span>
            </p>
          )}
          <div className="w-[220px]"><PhoneCountdown timer={phase.timer} /></div>
        </OtherTurn>
      );
  } else if (step === 'answering' && phase.solo) {
    const stake = <p className="text-[22px]">{m.play_at_stake()} <span className="font-mono font-semibold">{formatScore(phase.solo.win)}</span></p>;
    body = phase.solo.playerId === me.id ? (
      <div role="status" className="flex flex-1 flex-col justify-center gap-4 px-1.5">
        <p className="text-[15px] font-semibold">{questionTypeLabel(phase.questionType)} · {phase.themeName}</p>
        <h1 className={cn(title, 'text-[60px]')}>{m.play_answer_now()}</h1>
        {stake}
        <PhoneCountdown timer={phase.timer} />
        <p className="mt-3 text-base leading-[1.45]">{m.play_solo_hint()}</p>
      </div>
    ) : (
      <OtherTurn player={byId(phase.solo.playerId)} text={m.play_answering({ name: byId(phase.solo.playerId)?.name ?? '' })}>
        {stake}
        <div className="w-[220px]"><PhoneCountdown timer={phase.timer} /></div>
      </OtherTurn>
    );
  } else if (step === 'reveal' && phase.questionType === 'secretNoQuestion' && phase.solo) {
    const winner = byId(phase.solo.playerId);
    const delta = formatDelta(phase.solo.win);
    body = phase.solo.playerId === me.id ? (
      <div role="status" className="flex flex-1 flex-col items-center justify-center gap-3">
        <p className="font-title text-[clamp(4rem,27vw,6.5rem)] leading-none font-bold">{delta}</p>
        <p className="text-lg font-medium">{questionTypeLabel('secretNoQuestion')}</p>
      </div>
    ) : (
      <OtherTurn kicker={questionTypeLabel('secretNoQuestion')} player={winner} text={`${winner?.name ?? ''} ${delta}`} />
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
