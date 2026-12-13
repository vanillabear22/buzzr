import { useCallback, useEffect, useState } from 'react';
import type { RoomSummary } from '../../../shared/protocol/index.ts';
import { bootstrapHost, createHostRoom, retryDelay, takeOverRoom, type HostStart } from '../session.ts';
import { call } from '../socket.ts';
import { useGameStore } from '../store.ts';
import { tokens } from '../token-store.ts';
import type { HostSession } from '../tokens.ts';
import { hostErrorState } from './host-session-error.ts';
import { useCallEffect } from './use-call-effect.ts';

type HostSessionState =
  | { status: 'connecting' }
  | { status: 'ready'; session: HostSession }
  /** Своей комнаты нет, на сервере есть другие: взять одну из них или создать новую. */
  | { status: 'choose'; rooms: RoomSummary[] }
  /** Комнату взял другой пульт; вернуть управление — `retry`. */
  | { status: 'replaced' }
  /** Сервер не пускает: пульт открыт не на компьютере с игрой. Повторять бессмысленно. */
  | { status: 'not_local' }
  /** Временный сбой: повтор идёт автоматически, можно и вручную. */
  | { status: 'error'; message: string; failures: number };

export interface HostSessionResult {
  state: HostSessionState;
  retry: () => void;
  /** Из выбора: взять комнату по коду или (`null`) создать новую. */
  choose: (code: string | null) => void;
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
  const replaced = useGameStore((s) => s.hostReplaced);
  const [state, setState] = useState<HostSessionState>({ status: 'connecting' });
  const [attempt, setAttempt] = useState(0);

  useCallEffect(
    () => (connected && !replaced ? ensureHost() : null),
    {
      onResult: (start) =>
        setState(start.session ? { status: 'ready', session: start.session } : { status: 'choose', rooms: start.rooms }),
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
    [connected, replaced, attempt],
  );

  useEffect(() => {
    if (state.status !== 'error') return;
    const timer = setTimeout(() => setAttempt((n) => n + 1), retryDelay(state.failures));
    return () => clearTimeout(timer);
  }, [state]);

  const retry = useCallback(() => {
    useGameStore.getState().setHostReplaced(false);
    setAttempt((n) => n + 1);
  }, []);
  const choose = useCallback((code: string | null) => {
    setState({ status: 'connecting' });
    (code === null ? createHostRoom(call, tokens) : takeOverRoom(call, tokens, code)).then(
      (session) => setState({ status: 'ready', session }),
      (error: unknown) => {
        const next = hostErrorState(error);
        setState(next.status === 'not_local' ? next : { ...next, failures: 1 });
      },
    );
  }, []);
  return { state: replaced ? { status: 'replaced' } : state, retry, choose };
}
