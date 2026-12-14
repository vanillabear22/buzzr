import { useEffect, useState } from 'react';
import { FALSE_START_PENALTY_MS, type ButtonState } from '../../../shared/game/index.ts';

/** Что показывает кнопка: состояние с сервера или штраф фальстарта, который считает сам телефон. */
export type ShownButton = ButtonState | 'penalty';

// shortcut: штраф фальстарта только на телефоне, клиент с DevTools его обойдёт; на сервер — если появится онлайн-режим.
/** `early` — нажал во время чтения; `running` — кнопки открылись, идёт `FALSE_START_PENALTY_MS` блокировки. */
export interface FalseStart {
  early: boolean;
  running: boolean;
}

export const NO_FALSE_START: FalseStart = { early: false, running: false };

/** Нажатие во время чтения запоминается: штраф не даёт жать кнопку, пока вопрос не дочитан. */
export function pressFalseStart(fs: FalseStart, button: ButtonState, reading: boolean): FalseStart {
  return reading && button === 'closed' ? { early: true, running: false } : fs;
}

/** Смена шага: штраф начинается, когда кнопки открылись; на других шагах (кроме чтения) сбрасывается. */
export function stepFalseStart(fs: FalseStart, button: ButtonState, reading: boolean): FalseStart {
  if (reading) return fs;
  if (button !== 'open') return NO_FALSE_START;
  return fs.early ? { early: false, running: true } : fs;
}

export function shownButton(button: ButtonState, fs: FalseStart): ShownButton {
  return (button === 'closed' || button === 'open') && (fs.early || fs.running) ? 'penalty' : button;
}

/** Штраф фальстарта на телефоне (buzzer, «Фальстарт»): сервер о нём не знает. */
export function useFalseStart(button: ButtonState, reading: boolean) {
  const [fs, setFs] = useState(NO_FALSE_START);
  const [seen, setSeen] = useState({ button, reading });
  if (seen.button !== button || seen.reading !== reading) {
    setSeen({ button, reading });
    setFs(stepFalseStart(fs, button, reading));
  }

  useEffect(() => {
    if (!fs.running) return;
    const id = setTimeout(() => setFs(NO_FALSE_START), FALSE_START_PENALTY_MS);
    return () => clearTimeout(id);
  }, [fs.running]);

  return {
    shown: shownButton(button, fs),
    /** Идёт отсчёт после открытия кнопок; `false` при штрафе — ещё чтение. */
    running: fs.running,
    onPress: () => setFs((prev) => pressFalseStart(prev, button, reading)),
  };
}
