import { useCallback, useEffect, useState } from 'react';
import { CallError, describeError } from '../ack.ts';
import { bootstrapHost, retryDelay, type HostStart } from '../session.ts';
import { call } from '../socket.ts';
import { useGameStore } from '../store.ts';
import { tokens } from '../token-store.ts';
import type { HostSession } from '../tokens.ts';

export type HostSessionState =
  | { status: 'connecting' }
  /** `lostRoom` — код прежней комнаты, пропавшей после перезапуска сервера (для предупреждения). */
  | { status: 'ready'; session: HostSession; lostRoom: string | null }
  /** Сервер не пускает: пульт открыт не на компьютере с игрой. Повторять бессмысленно. */
  | { status: 'forbidden' }
  /** Временный сбой: повтор идёт автоматически, можно и вручную. */
  | { status: 'error'; message: string; failures: number };

export interface HostSessionResult {
  state: HostSessionState;
  retry: () => void;
  /** Скрыть предупреждение о пропавшей комнате. */
  dismissLost: () => void;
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

  useEffect(() => {
    if (!connected) return;
    let active = true;
    ensureHost().then(
      (start) =>
        active &&
        // после переподключения к той же комнате не теряем ещё не закрытое предупреждение
        setState((prev) => ({
          status: 'ready',
          session: start.session,
          lostRoom: start.lostRoom ?? (prev.status === 'ready' && prev.session.code === start.session.code ? prev.lostRoom : null),
        })),
      (error: unknown) => {
        if (!active) return;
        if (error instanceof CallError && error.code === 'forbidden') {
          setState({ status: 'forbidden' });
          return;
        }
        setState((prev) => ({
          status: 'error',
          message: describeError(error),
          failures: (prev.status === 'error' ? prev.failures : 0) + 1,
        }));
      },
    );
    return () => {
      active = false;
    };
  }, [connected, attempt]);

  useEffect(() => {
    if (state.status !== 'error') return;
    const timer = setTimeout(() => setAttempt((n) => n + 1), retryDelay(state.failures));
    return () => clearTimeout(timer);
  }, [state]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const dismissLost = useCallback(
    () => setState((prev) => (prev.status === 'ready' ? { ...prev, lostRoom: null } : prev)),
    [],
  );
  return { state, retry, dismissLost };
}
