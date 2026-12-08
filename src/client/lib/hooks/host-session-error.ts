import { describeError, isCallError } from '../ack.ts';

export type HostErrorState =
  /** Сервер не пускает: пульт открыт не на компьютере с игрой. Повторять бессмысленно. */
  | { status: 'not_local' }
  /** Временный сбой: повтор идёт автоматически. */
  | { status: 'error'; message: string };

/** Ошибка запуска пульта → состояние: `host_not_local` окончательна, остальное повторяется. */
export function hostErrorState(error: unknown): HostErrorState {
  if (isCallError(error, 'host_not_local')) return { status: 'not_local' };
  return { status: 'error', message: describeError(error) };
}
