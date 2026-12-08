import { useEffect, useRef, type DependencyList } from 'react';

export interface CallHandlers<T> {
  onResult: (value: T) => void;
  onError?: (error: unknown) => void;
}

/** Подписка на результат: после `cancel()` ни один обработчик не вызывается. Ядро `useCallEffect` без React. */
export function watchCall<T>(request: Promise<T>, handlers: () => CallHandlers<T>): () => void {
  let active = true;
  request.then(
    (value) => {
      if (active) handlers().onResult(value);
    },
    (error: unknown) => {
      if (active) handlers().onError?.(error);
    },
  );
  return () => {
    active = false;
  };
}

/**
 * Запрос в эффекте: `request` вызывается при смене `deps`; `null` — запрос не нужен (например, нет соединения).
 * Ответ предыдущего запроса после смены `deps` или размонтирования игнорируется. Обработчики берутся
 * свежие на момент ответа, поэтому в `deps` их включать не нужно.
 */
export function useCallEffect<T>(request: () => Promise<T> | null, handlers: CallHandlers<T>, deps: DependencyList): void {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    const promise = request();
    if (!promise) return;
    return watchCall(promise, () => latest.current);
    // request и deps задаёт вызывающий: список зависимостей намеренно передаётся снаружи
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
