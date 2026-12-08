import { m } from '@/i18n';
import { useState } from 'react';
import { acceptsPrice, type PlayerControls, type PlayerPublic } from '../../../shared/game/index.ts';
import type { PlayerIntent } from '../../../shared/protocol/index.ts';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';

type Intent = Extract<PlayerIntent, { type: 'giveSecret' | 'stake' | 'choosePrice' }>;
export interface SpecialControlsProps {
  controls: PlayerControls;
  players: readonly PlayerPublic[];
  busy: boolean;
  send: (action: Intent) => void;
}

export function AmountForm({ min, max, initial, label, busy, submit, valid, button = m.game_stake_place() }: {
  min: number; max: number; initial: number; label: string; busy: boolean; submit: (value: number) => void;
  valid?: (value: number) => boolean; button?: string;
}) {
  const [text, setText] = useState(String(initial));
  const amount = Number(text);
  return (
    <form className="flex items-end gap-2" onSubmit={event => { event.preventDefault(); submit(amount); }}>
      <label className="grid gap-1">{label}
        <Input aria-label={label} type="number" inputMode="numeric" min={min} max={max} step={1} required value={text}
          onChange={event => setText(event.target.value)} />
      </label>
      <Button disabled={busy || !text || !Number.isInteger(amount) || amount < min || amount > max || (valid && !valid(amount))}>{button}</Button>
    </form>
  );
}

export function SpecialControls({ controls, players, busy, send }: SpecialControlsProps) {
  switch (controls.kind) {
    case 'none': return null;
    case 'giveSecret':
      return <fieldset disabled={busy} className="flex flex-wrap gap-2"><legend>{m.game_give_secret()}</legend>
        {controls.targets.map(id => <Button key={id} onClick={() => send({ type: 'giveSecret', targetId: id })}>
          {players.find(p => p.id === id)?.name}</Button>)}</fieldset>;
    case 'choosePrice': {
      const { min, max, step } = controls.range;
      if (step === 0 || step >= max - min) return <fieldset disabled={busy} className="flex gap-2">
        <legend>{m.game_choose_price()}</legend>{[min, max].map(price =>
          <Button key={price} onClick={() => send({ type: 'choosePrice', price })}>{price}</Button>)}</fieldset>;
      return <AmountForm min={min} max={max} initial={min} busy={busy} button={m.game_choose()} label={m.game_price_range({ min, max, step })}
        valid={price => acceptsPrice(controls.range, price)} submit={price => send({ type: 'choosePrice', price })} />;
    }
    case 'stake':
      return <div className="grid gap-3">
        {controls.minRaise <= controls.max && <AmountForm key={controls.minRaise} min={controls.minRaise} max={controls.max}
          initial={controls.minRaise} label={m.game_stake_label()} busy={busy} submit={amount => send({ type: 'stake', bid: { kind: 'raise', amount } })} />}
        <div className="flex gap-2">
          {controls.canPass && <Button disabled={busy} onClick={() => send({ type: 'stake', bid: { kind: 'pass' } })}>{m.game_pass()}</Button>}
          {controls.canAllIn && <Button disabled={busy} onClick={() => send({ type: 'stake', bid: { kind: 'allIn' } })}>{m.game_all_in()}</Button>}
        </div></div>;
  }
}
