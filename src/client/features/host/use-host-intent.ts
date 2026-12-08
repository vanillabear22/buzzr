import { useCallback, useRef, useState } from 'react';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { describeError } from '@/lib/ack';
import { call } from '@/lib/socket';

export interface HostIntentRunner {
  /** Отправляет намерение. `false`, если занято (ждём ack предыдущего) или сервер отказал. */
  run: (intent: HostIntent) => Promise<boolean>;
  /** Ждём ack: кнопки блокируются, повторный вызов `run` игнорируется. */
  busy: boolean;
  error: string | null;
}

/** Одна очередь на весь пульт: пока не пришёл ack, второе действие не уходит (двойной клик, залипший пробел). */
export function useHostIntent(): HostIntentRunner {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);

  const run = useCallback(async (intent: HostIntent) => {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      await call('host:action', intent);
      return true;
    } catch (e) {
      setError(describeError(e));
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }, []);

  return { run, busy, error };
}
