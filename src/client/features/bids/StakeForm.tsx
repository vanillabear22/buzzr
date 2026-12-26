import { useState } from 'react';
import { m } from '@/i18n';
import { formatScore } from '@/lib/format';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

const chip = 'h-14 flex-1 rounded-[28px] bg-ink/12 text-xl font-semibold disabled:text-ink/45';

/** Крупное числовое поле телефона с пределами и главной кнопкой; `children` — между ними. */
export function AmountForm({ label, min, max, initial = min, color, busy, button, onSubmit, children }: {
  label: React.ReactNode; min: number; max: number; initial?: number; color: number;
  busy: boolean; button: string; onSubmit: (amount: number) => void; children?: React.ReactNode;
}) {
  const [text, setText] = useState(String(initial));
  const amount = Number(text);
  const valid = text !== '' && Number.isInteger(amount) && amount >= min && amount <= max;
  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); if (valid) onSubmit(amount); }}>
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

/** Ставка на телефоне: аукцион, ставка всех и финал. Поставить нельзя (`min > max`) — остаются «Пас» и «Ва-банк». */
export function StakeForm({ min, max, initial, allIn, pass, color, busy, onStake }: {
  min: number; max: number; initial?: number;
  /** Сумма ва-банка; `null` — кнопки нет. */
  allIn: { amount: number; onClick: () => void } | null;
  /** Только аукцион. */
  pass?: { disabled: boolean; onClick: () => void };
  color: number; busy: boolean; onStake: (amount: number) => void;
}) {
  const extra = (pass || allIn) && (
    <div className="flex gap-2.5">
      {pass && <button type="button" className={chip} disabled={busy || pass.disabled} onClick={pass.onClick}>{m.game_pass()}</button>}
      {allIn && <button type="button" className={chip} disabled={busy} onClick={allIn.onClick}>{m.common_all_in()} · {formatScore(allIn.amount)}</button>}
    </div>
  );
  if (min > max) return extra;
  return (
    <AmountForm
      label={<>{m.common_your_stake()} <span className="font-normal">· {m.game_stake_range({ min: formatScore(min), max: formatScore(max) })}</span></>}
      min={min} max={max} initial={initial} color={color} busy={busy} button={m.game_stake_place()} onSubmit={onStake}>
      {extra}
    </AmountForm>
  );
}

/** Тайная ставка: финал и ставка всех (Fin-Phone-Bet, Fin-Phone-Bet-Done). Сданную можно изменить, пока сдали не все. */
export function SecretStake({ kicker, themeName, stake, min, max, color, busy, countdown, onStake }: {
  kicker: string; themeName: string;
  /** Что уже поставлено. */
  stake: number | null;
  min: number; max: number; color: number; busy: boolean; countdown: React.ReactNode; onStake: (amount: number) => void;
}) {
  const [editing, setEditing] = useState(stake === null);
  if (!editing && stake !== null) {
    return (
      <>
        <div role="status" className="flex flex-1 flex-col justify-center gap-3 px-1.5">
          <p className="text-lg font-medium">{m.common_your_stake()}</p>
          <p className="font-title text-[88px] leading-none font-bold">{formatScore(stake)}</p>
          <p className="text-lg leading-[1.4]">{m.play_can_change_stake()}</p>
          {countdown}
        </div>
        <button type="button" className="h-16 w-full shrink-0 rounded-[28px] bg-ink/12 text-xl font-semibold" onClick={() => setEditing(true)}>
          {m.play_change_stake()}
        </button>
      </>
    );
  }
  const submit = (amount: number) => {
    onStake(amount);
    setEditing(false);
  };
  return (
    <>
      <div className="flex flex-col gap-2.5 px-1.5 pt-1">
        <p className="text-[15px] font-semibold">{kicker}</p>
        <p className="font-title text-[40px] leading-[1.1] font-bold wrap-anywhere">{themeName}</p>
        {countdown}
      </div>
      <span className="flex-1" />
      <StakeForm min={min} max={max} initial={stake ?? min} color={color} busy={busy} onStake={submit}
        allIn={max > min ? { amount: max, onClick: () => submit(max) } : null} />
    </>
  );
}
