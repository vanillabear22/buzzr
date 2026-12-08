import { useState } from 'react';
import { describeError } from '../ack.ts';

/** Итог `run`: значение, ошибка или «проигнорировано» (предыдущее действие ещё выполняется). */
export type ActionResult<T> = { ok: true; value: T } | { ok: false; ignored: true } | { ok: false; ignored: false; error: unknown };

export interface ActionSink {
  onBusy: (busy: boolean) => void;
  onError: (message: string | null) => void;
}

export interface ActionRunner {
  run: <T>(action: () => Promise<T>) => Promise<ActionResult<T>>;
  clearError: () => void;
}

/**
 * Ядро `useAsyncAction` без React: одно действие за раз. Флаг ставится синхронно, поэтому второй вызов
 * в том же тике (двойной клик, залипший пробел) отбрасывается до того, как state успеет перерисоваться.
 */
export function createActionRunner(sink: ActionSink, describe: (error: unknown) => string = describeError): ActionRunner {
  let locked = false;
  return {
    async run(action) {
      if (locked) return { ok: false, ignored: true };
      locked = true;
      sink.onBusy(true);
      sink.onError(null);
      try {
        return { ok: true, value: await action() };
      } catch (error) {
        sink.onError(describe(error));
        return { ok: false, ignored: false, error };
      } finally {
        locked = false;
        sink.onBusy(false);
      }
    },
    clearError: () => sink.onError(null),
  };
}

export interface AsyncAction {
  /** Выполняет действие; пока предыдущее не завершилось, повторный вызов возвращает `{ ok: false, ignored: true }`. Не бросает. */
  run: ActionRunner['run'];
  /** Действие выполняется: блокируйте кнопки. */
  busy: boolean;
  /** Русский текст последней ошибки (`describeError`); сбрасывается началом следующего `run`. */
  error: string | null;
  clearError: () => void;
}

export function useAsyncAction(): AsyncAction {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // setState стабилен, поэтому раннер создаётся один раз и `run` не меняется между рендерами
  const [runner] = useState(() => createActionRunner({ onBusy: setBusy, onError: setError }));
  return { run: runner.run, busy, error, clearError: runner.clearError };
}
