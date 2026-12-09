import { useCallback, useEffect, useState } from 'react';
import { bootstrapHost, retryDelay, type HostStart } from '../session.ts';
import { call } from '../socket.ts';
import { useGameStore } from '../store.ts';
import { tokens } from '../token-store.ts';
import type { HostSession } from '../tokens.ts';
import { hostErrorState } from './host-session-error.ts';
import { useCallEffect } from './use-call-effect.ts';

export type HostSessionState =
  | { status: 'connecting' }
  | { status: 'ready'; session: HostSession }
  /** Сервер не пускает: пульт открыт не на компьютере с игрой. Повторять бессмысленно. */
  | { status: 'not_local' }
  /** Временный сбой: повтор идёт автоматически, можно и вручную. */
  | { status: 'error'; message: string; failures: number };

export interface HostSessionResult {
  state: HostSessionState;
  retry: () => void;
}

/** Один запуск за раз: StrictMode вызывает эффект дважды и без этого создал бы две комнаты. */
let pending: Promise<HostStart> | null = null;

function ensureHost(): Promise<HostStart> {
  pending ??= bootstrapHost(call, tokens).finally(() => {
    pending = null;
  });
  return pending;
}

/**
 * Комната ведущего: после каждого (пере)подключения сокета — resume сохранённой или создание новой.
 * При временной ошибке повторяет с растущей задержкой (2 с, 5 с, затем раз в 10 с).
 */
export function useHostSession(): HostSessionResult {
  const connected = useGameStore((s) => s.connected);
  const [state, setState] = useState<HostSessionState>({ status: 'connecting' });
  const [attempt, setAttempt] = useState(0);

  useCallEffect(
    () => (connected ? ensureHost() : null),
    {
      onResult: ({ session }) => setState({ status: 'ready', session }),
      onError: (error) => {
        const next = hostErrorState(error);
        if (next.status === 'not_local') {
          setState(next);
          return;
        }
        setState((prev) => ({
          ...next,
          failures: (prev.status === 'error' ? prev.failures : 0) + 1,
        }));
      },
    },
    [connected, attempt],
  );

  useEffect(() => {
    if (state.status !== 'error') return;
    const timer = setTimeout(() => setAttempt((n) => n + 1), retryDelay(state.failures));
    return () => clearTimeout(timer);
  }, [state]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry };
}
