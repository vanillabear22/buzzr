import { Check, Clock, X } from 'lucide-react';
import { useState } from 'react';
import { FINAL_ANSWER_MAX_LENGTH, type PlayerPhaseView, type PlayerView } from '../../../shared/game/index.ts';
import type { PlayerIntent } from '../../../shared/protocol/index.ts';
import { TimerBar } from '@/features/buzzer/TimerBar';
import { OptionForm } from '@/features/question/OptionForm';
import { m } from '@/i18n';
import { formatClock } from '@/lib/clock';
import { formatDelta, formatScore } from '@/lib/format';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { playerText } from '@/lib/player-colors';
import { call } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { HostGoneNote } from '@/features/lobby/HostGone';
import { PlayerAvatar } from '@/ui/player-avatar';

type Final = Extract<PlayerPhaseView, { kind: 'final' }>;
type Send = (intent: PlayerIntent) => void;

const title = 'font-title font-bold leading-[1.1] wrap-anywhere';
const main = 'h-[88px] w-full shrink-0 rounded-[44px] bg-ink text-[22px] font-semibold outline-none focus-visible:ring-4 focus-visible:ring-ink/40 disabled:opacity-60';
const field = 'rounded-[26px] bg-ink/10 text-ink outline-none focus-visible:ring-4 focus-visible:ring-ink/40';
const secondary = 'h-16 w-full shrink-0 rounded-[28px] bg-ink/12 text-xl font-semibold';

function Countdown({ phase }: { phase: Final }) {
  const countdown = useCountdown(phase.timer);
  if (!countdown) return null;
  return (
    <div className="flex w-full items-center gap-3">
      <div className="flex-1"><TimerBar countdown={countdown} /></div>
      <span className="font-mono text-[15px] font-semibold">{formatClock(countdown.remainingMs)}</span>
    </div>
  );
}

/** Тёмная карточка снизу: подписи слева, значения справа. */
function Info({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <dl className="flex shrink-0 flex-col gap-2.5 rounded-[28px] bg-ink px-[22px] py-[18px] text-paper">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-2.5">
          <dt className="w-[84px] shrink-0 text-[13px] text-haze">{label}</dt>
          <dd className="min-w-0 text-[17px] font-semibold wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function stepLabel(step: Final['step']['kind']): string {
  return {
    remove: m.play_final_step_remove,
    stake: m.play_final_step_stake,
    answer: m.play_final_step_answer,
    judge: m.play_final_step_judge,
    reveal: m.play_final_step_reveal,
  }[step]();
}

/** Вычёркивание (Fin-Phone-Strike-Me, Fin-Phone-Strike-Other). */
function Strike({ phase, view, color, busy, send }: { phase: Final; view: PlayerView; color: number; busy: boolean; send: Send }) {
  if (phase.myTurn) {
    return (
      <>
        <div className="flex flex-col gap-2.5 px-1.5 pt-1">
          <h1 className={cn(title, 'text-[30px]')}>{m.play_remove_theme_turn()}</h1>
          <Countdown phase={phase} />
        </div>
        <ul aria-label={m.game_final_themes_aria()} className="flex flex-1 flex-col justify-end gap-2">
          {phase.themes.map((theme) => (
            <li key={theme.index}>
              {theme.removed ? (
                <p className="flex h-[52px] items-center rounded-[20px] bg-ink/8 px-[18px] text-[17px] text-ink/75 line-through">
                  {theme.name}
                  <span className="sr-only"> {m.game_theme_removed_sr()}</span>
                </p>
              ) : (
                <button type="button" disabled={busy} aria-label={m.game_final_remove_theme({ name: theme.name })}
                  onClick={() => send({ type: 'removeTheme', themeIndex: theme.index })}
                  className={cn('flex min-h-[52px] w-full items-center gap-3 rounded-[20px] bg-ink px-[18px] py-2 text-left text-[17px] font-semibold outline-none focus-visible:ring-4 focus-visible:ring-ink/40', playerText(color))}>
                  <span className="min-w-0 wrap-anywhere">{theme.name}</span>
                  <span className="flex-1" />
                  <X aria-hidden="true" strokeWidth={2.4} className="size-[18px] shrink-0" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </>
    );
  }
  const remover = view.players.find((p) => p.id === phase.removerId);
  return (
    <>
      <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        {remover && <PlayerAvatar name={remover.name} color={remover.color} className="size-[120px] text-[52px]" />}
        <p className={cn(title, 'text-[30px]')}>{m.play_final_remover({ name: remover?.name ?? m.game_player_fallback() })}</p>
        <div className="w-[220px]"><Countdown phase={phase} /></div>
      </div>
      <ul aria-label={m.game_final_themes_aria()} className="flex shrink-0 flex-wrap justify-center gap-2">
        {phase.themes.map((theme) => (
          <li key={theme.index} className={cn('rounded-full px-3 py-1.5 text-sm', theme.removed ? 'bg-ink/8 text-ink/75 line-through' : 'bg-ink/14 font-semibold')}>
            {theme.name}
            {theme.removed && <span className="sr-only"> {m.game_theme_removed_sr()}</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Ставка (Fin-Phone-Bet, Fin-Phone-Bet-Done): сданную можно изменить, пока сдали не все. */
function Stake({ phase, color, busy, send }: { phase: Final; color: number; busy: boolean; send: Send }) {
  const limit = Math.max(1, phase.me.maxStake);
  const [editing, setEditing] = useState(phase.me.stake === null);
  const [text, setText] = useState(String(phase.me.stake ?? 1));
  const amount = Number(text);
  const valid = text !== '' && Number.isInteger(amount) && amount >= 1 && amount <= limit;
  if (!editing && phase.me.stake !== null) {
    return (
      <>
        <div role="status" className="flex flex-1 flex-col justify-center gap-3 px-1.5">
          <p className="text-lg font-medium">{m.game_stake_label()}</p>
          <p className="font-title text-[88px] leading-none font-bold">{formatScore(phase.me.stake)}</p>
          <p className="text-lg leading-[1.4]">{m.play_can_change_stake()}</p>
          <Countdown phase={phase} />
        </div>
        <button type="button" className={secondary} onClick={() => setEditing(true)}>{m.play_change_stake()}</button>
      </>
    );
  }
  return (
    <form className="flex flex-1 flex-col gap-4" onSubmit={(event) => {
      event.preventDefault();
      if (!valid) return;
      send({ type: 'finalStake', amount });
      setEditing(false);
    }}>
      <div className="flex flex-col gap-2.5 px-1.5 pt-1">
        <p className="text-[15px] font-semibold">{m.play_final_theme()}</p>
        <p className={cn(title, 'text-[40px]')}>{phase.themeName}</p>
        <Countdown phase={phase} />
      </div>
      <span className="flex-1" />
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{m.game_stake_label()} <span className="font-normal">· {m.game_stake_hint({ limit: formatScore(limit) })}</span></span>
        <input type="number" inputMode="numeric" min={1} max={limit} step={1} required value={text}
          onChange={(event) => setText(event.target.value)}
          className={cn(field, 'h-20 text-center font-title text-[40px] font-bold')} />
      </label>
      <button disabled={busy || !valid} className={cn(main, playerText(color))}>{m.game_stake_place()}</button>
    </form>
  );
}

/** Ответ (Fin-Phone-Answer, Fin-Phone-Answer-Done). */
function Answer({ phase, color, busy, send }: { phase: Final; color: number; busy: boolean; send: Send }) {
  const [editing, setEditing] = useState(phase.me.answer === null);
  const [text, setText] = useState(phase.me.answer ?? '');
  if (!editing && phase.me.answer !== null) {
    return (
      <>
        <div role="status" className="flex flex-1 flex-col justify-center gap-3 px-1.5">
          <p className="text-lg font-medium">{m.play_answer_accepted()}</p>
          <p className={cn(title, 'text-[44px]')}>{phase.me.answerText || m.play_no_answer()}</p>
          <p className="text-lg leading-[1.4]">{m.play_can_change_answer()}</p>
          <Countdown phase={phase} />
        </div>
        <button type="button" className={secondary} onClick={() => setEditing(true)}>{m.play_change_answer()}</button>
      </>
    );
  }
  const submit = (answer: string) => {
    send({ type: 'finalAnswer', text: answer });
    setEditing(false);
  };
  const question = (
    <section aria-label={m.play_question_text()} className="flex min-h-0 flex-col gap-2.5 overflow-y-auto px-1.5 pt-1">
      <p className="text-[15px] font-semibold">{phase.themeName} · {m.play_final_stake({ stake: formatScore(phase.me.stake ?? 0) })}</p>
      {phase.texts.map((t, i) => <p key={i} className="text-[21px] leading-[1.32] font-medium wrap-anywhere">{t}</p>)}
      <Countdown phase={phase} />
    </section>
  );
  if (phase.options.length > 0) {
    return (
      <OptionForm options={phase.options} initial={phase.me.answer} color={color} busy={busy} button={m.play_send_answer()} onSubmit={submit}>
        {question}
      </OptionForm>
    );
  }
  return (
    <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={(event) => {
      event.preventDefault();
      submit(text);
    }}>
      {question}
      <span className="flex-1" />
      <label className="flex flex-col gap-2">
        <span className="flex text-sm font-semibold">
          {m.play_your_answer()}
          <span className="flex-1" />
          <span aria-hidden="true" className="font-mono font-normal">{text.length} / {FINAL_ANSWER_MAX_LENGTH}</span>
        </span>
        <textarea rows={2} maxLength={FINAL_ANSWER_MAX_LENGTH} value={text} onChange={(event) => setText(event.target.value)}
          className={cn(field, 'resize-none rounded-[22px] px-[18px] py-4 text-[22px] font-semibold')} />
      </label>
      <button disabled={busy} className={cn(main, playerText(color))}>{m.play_send_answer()}</button>
    </form>
  );
}

/** Проверка и раскрытие (Fin-Phone-Check, Fin-Phone-Reveal): свой итог после своего раскрытия. */
function Result({ phase, view }: { phase: Final; view: PlayerView }) {
  const { me } = view;
  const mine = phase.revealed.find((r) => r.playerId === me.id);
  const rows: [string, string][] = [
    [m.play_info_stake(), formatScore(phase.me.stake ?? 0)],
    [m.play_info_answer(), phase.me.answerText || m.play_no_answer()],
  ];
  if (!mine) {
    return (
      <>
        <div role="status" className="flex flex-1 flex-col justify-center gap-3.5 px-1.5">
          <span className="flex size-16 items-center justify-center rounded-full bg-ink/12">
            <Clock aria-hidden="true" strokeWidth={1.8} className="size-8" />
          </span>
          <h1 className={cn(title, 'text-[44px]')}>{m.play_checking()}</h1>
          <p className="text-lg leading-[1.4]">{m.play_checking_hint()}</p>
        </div>
        <Info rows={rows} />
      </>
    );
  }
  const delta = mine.correct ? mine.stake : -mine.stake;
  const Icon = mine.correct ? Check : X;
  const verdict = mine.correct ? m.game_correct_sr() : m.game_wrong_sr();
  return (
    <>
      <div role="status" aria-label={`${verdict}, ${formatDelta(delta)}`} className="flex flex-1 flex-col items-center justify-center gap-3">
        <span aria-hidden="true" className={cn('flex size-[72px] items-center justify-center rounded-full bg-ink', playerText(me.color))}>
          <Icon strokeWidth={2.6} className="size-9" />
        </span>
        <p aria-hidden="true" className="font-title text-[clamp(3.5rem,24vw,6rem)] leading-none font-bold">{formatDelta(delta)}</p>
        <p aria-hidden="true" className="font-mono text-[22px] font-semibold">{formatScore(me.score - delta)} → {formatScore(me.score)}</p>
      </div>
      <Info rows={[...rows, [m.play_info_correct(), phase.answers?.join(', ') ?? m.play_correct_later()]]} />
    </>
  );
}

/** Финал на телефоне (Fin-Phone-*): одно действие шага крупно, своё — только своё. */
export function StageActions({ phase, view }: { phase: Final; view: PlayerView }) {
  const { run, busy, error } = useAsyncAction();
  const send: Send = (intent) => void run(() => call('player:action', intent));
  const step = phase.step.kind;
  const names = phase.participants.map((id) => view.players.find((p) => p.id === id)?.name ?? m.game_player_fallback()).join(', ');
  return (
    <>
      {error && <p role="alert" className="px-1.5 font-semibold">{error}</p>}
      {!phase.me.participant ? (
        <>
          <div role="status" className="flex flex-1 flex-col justify-center gap-3.5 px-1.5">
            <h1 className={cn(title, 'text-[34px]')}>{m.play_not_in_final()}</h1>
            <p className="text-lg leading-[1.4]">{m.play_not_in_final_hint()}</p>
          </div>
          <Info rows={[[m.play_final_now(), stepLabel(step)], [m.play_final_participants(), names]]} />
        </>
      ) : step === 'remove' ? (
        <>
          {!view.hostConnected && <HostGoneNote />}
          <Strike phase={phase} view={view} color={view.me.color} busy={busy || !view.hostConnected} send={send} />
        </>
      ) : step === 'stake' ? (
        <Stake phase={phase} color={view.me.color} busy={busy} send={send} />
      ) : step === 'answer' ? (
        <Answer phase={phase} color={view.me.color} busy={busy} send={send} />
      ) : (
        <Result phase={phase} view={view} />
      )}
    </>
  );
}
