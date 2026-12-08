import type { Socket, Server } from 'socket.io';
import {
  AppError,
  ackError,
  ackOk,
  clientEvents,
  type Ack,
  type AckData,
  type ClientEventName,
  type ClientParsedPayload,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '../../shared/protocol/index.ts';

export type InterServerEvents = Record<never, never>;

/** Сервер Socket.IO с типизированными событиями; `D` — тип `socket.data`. */
export type TypedServer<D = unknown> = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, D>;
/** Сокет с типизированными событиями; `D` — тип `socket.data`. */
export type TypedSocket<D = unknown> = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, D>;

export interface HandleLogger {
  error(obj: object, msg: string): void;
}

export type Handler<E extends ClientEventName> = (
  payload: ClientParsedPayload<E>,
) => AckData<E> | Promise<AckData<E>>;

type LooseListener = (...args: unknown[]) => void;

/**
 * Регистрирует обработчик события клиента. Схема payload берётся из реестра `clientEvents` (единый
 * источник с типами). Порядок: валидация → `fn` → ack.
 * - payload не прошёл схему → ack `invalid_payload` (без деталей схемы);
 * - `fn` бросил `AppError` → ack с его кодом и сообщением;
 * - любое другое исключение → ack `internal` с общим сообщением и запись в `logger`.
 * Ack-колбэк клиента необязателен: без него ответ просто не отправляется.
 */
export function handle<E extends ClientEventName, D>(
  socket: TypedSocket<D>,
  event: E,
  fn: Handler<E>,
  logger: HandleLogger,
): void {
  const schema = clientEvents[event].payload;
  const listener: LooseListener = (...args) => {
    const last = args[args.length - 1];
    const ack = typeof last === 'function' ? (last as (response: Ack<AckData<E>>) => void) : undefined;
    const raw = typeof args[0] === 'function' ? undefined : args[0];

    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      ack?.(ackError('invalid_payload', 'Некорректные данные запроса.'));
      return;
    }

    void (async () => {
      try {
        const data = await fn(parsed.data as ClientParsedPayload<E>);
        ack?.(ackOk(data));
      } catch (error) {
        if (error instanceof AppError) {
          ack?.(ackError(error.code, error.message));
          return;
        }
        logger.error({ err: error, event }, 'socket handler failed');
        ack?.(ackError('internal', 'Внутренняя ошибка сервера.'));
      }
    })();
  };
  (socket as unknown as { on(event: string, listener: LooseListener): void }).on(event, listener);
}
