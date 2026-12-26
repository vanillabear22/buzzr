import { useState } from 'react';
import type { PhoneOption } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

/**
 * Выбор варианта на телефоне. Отправляет отдельная кнопка: после «Жми» палец ещё над экраном,
 * и повторное нажатие выбрало бы вариант случайно.
 */
export function OptionForm({ options, unavailable = [], initial = null, color, busy, button, onSubmit, children }: {
  options: readonly PhoneOption[];
  /** Метки, которые уже выбрали и ошиблись. */
  unavailable?: readonly string[];
  initial?: string | null;
  color: number;
  busy: boolean;
  button: string;
  onSubmit: (label: string) => void;
  /** Тема, вопрос и отсчёт над вариантами. */
  children?: React.ReactNode;
}) {
  const [chosen, setChosen] = useState(initial);
  return (
    <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={(event) => {
      event.preventDefault();
      if (chosen !== null) onSubmit(chosen);
    }}>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-1">
        {children}
        <fieldset disabled={busy} className="mt-auto flex flex-col gap-2">
          <legend className="sr-only">{m.play_choose_option()}</legend>
          {options.map(({ label, text }) => {
            const off = unavailable.includes(label);
            return (
              <label key={label} className={cn(
                'flex min-h-16 items-center gap-4 rounded-3xl px-[18px] py-3 text-xl leading-tight font-semibold has-focus-visible:ring-4 has-focus-visible:ring-ink/40',
                off ? 'bg-ink/8 text-ink/75 line-through' : chosen === label ? cn('bg-ink', playerText(color)) : 'bg-ink/12',
              )}>
                <input type="radio" name="option" value={label} checked={chosen === label} disabled={off}
                  onChange={() => setChosen(label)} className="sr-only" />
                <span className="font-title text-2xl font-bold">{label}</span>
                {text !== null && <span className="min-w-0 wrap-anywhere">{text}</span>}
              </label>
            );
          })}
        </fieldset>
      </div>
      <button disabled={busy || chosen === null}
        className={cn('h-[88px] w-full shrink-0 rounded-[44px] bg-ink text-[22px] font-semibold outline-none focus-visible:ring-4 focus-visible:ring-ink/40 disabled:opacity-60', playerText(color))}>
        {button}
      </button>
    </form>
  );
}
