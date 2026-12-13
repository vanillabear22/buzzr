import { useCallback } from 'react';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { call } from '@/lib/socket';

export interface HostIntentRunner {
  /** Отправляет намерение. `false`, если занято (ждём ack предыдущего) или сервер отказал. */
  run: (intent: HostIntent) => Promise<boolean>;
  /** Удалить игрока (вне лобби — только отключённого). */
  removePlayer: (playerId: string) => Promise<boolean>;
  /** Ждём ack: кнопки блокируются, повторный вызов `run` игнорируется. */
  busy: boolean;
  error: string | null;
}

/** Одна очередь на весь пульт: пока не пришёл ack, второе действие не уходит (двойной клик, залипший пробел). */
export function useHostIntent(): HostIntentRunner {
  const action = useAsyncAction();
  const { run: runAction } = action;
  const run = useCallback(
    async (intent: HostIntent) => (await runAction(() => call('host:action', intent))).ok,
    [runAction],
  );
  const removePlayer = useCallback(
    async (playerId: string) => (await runAction(() => call('host:removePlayer', { playerId }))).ok,
    [runAction],
  );
  return { run, removePlayer, busy: action.busy, error: action.error };
}
