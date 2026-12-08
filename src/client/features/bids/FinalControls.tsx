import { m } from '@/i18n';
import { useState } from 'react';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import type { FinalTheme } from './FinalThemes';

/** Кнопки-темы для вычёркивания: одна ровная сетка, только оставшиеся темы. */
export function RemoveThemeButtons({ themes, busy, size, onRemove }: {
  themes: readonly FinalTheme[]; busy: boolean; size: 'phone' | 'host'; onRemove: (themeIndex: number) => void;
}) {
  const phone = size === 'phone';
  return (
    <div role="group" aria-label={m.game_final_remove_aria()} className={phone ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2'}>
      {themes.filter((theme) => !theme.removed).map((theme) => (
        <Button
          key={theme.index}
          variant="outline"
          size={phone ? 'lg' : 'default'}
          disabled={busy}
          aria-label={m.game_final_remove_theme({ name: theme.name })}
          className={phone ? 'h-auto min-h-14 text-lg whitespace-normal' : 'h-auto min-h-9 py-2 whitespace-normal'}
          onClick={() => onRemove(theme.index)}
        >
          {theme.name}
        </Button>
      ))}
    </div>
  );
}

/** Тайная ставка: крупное поле, подсказка диапазона и «Ва-банк» (вся сумма до предела). */
export function StakeField({ max, initial, busy, submit }: {
  max: number; initial: number | null; busy: boolean; submit: (amount: number) => void;
}) {
  const limit = Math.max(1, max);
  const [text, setText] = useState(String(initial ?? 1));
  const amount = Number(text);
  const valid = text !== '' && Number.isInteger(amount) && amount >= 1 && amount <= limit;
  return (
    <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); if (valid) submit(amount); }}>
      <label htmlFor="final-stake" className="text-lg font-semibold">{m.game_stake_label()}</label>
      <Input
        id="final-stake"
        type="number"
        inputMode="numeric"
        min={1}
        max={limit}
        step={1}
        required
        value={text}
        aria-describedby="final-stake-hint"
        onChange={(event) => setText(event.target.value)}
        className="h-16 border-2 border-paper/60 bg-stage text-center font-title text-3xl md:text-3xl"
      />
      <p id="final-stake-hint" className="text-center text-haze">{m.game_stake_hint({ limit })}</p>
      <div className="grid grid-cols-2 gap-3">
        <Button size="lg" className="h-14 text-lg" disabled={busy || !valid}>{m.game_stake_place()}</Button>
        <Button type="button" size="lg" variant="outline" className="h-14 text-lg" disabled={busy} onClick={() => submit(limit)}>
          {m.game_all_in()}
        </Button>
      </div>
    </form>
  );
}
