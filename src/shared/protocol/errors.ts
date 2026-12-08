import { z } from 'zod';
import { RULE_ERROR_CODES } from '../game/index.ts';

/** Коды ошибок сокета: правила игры + транспортные и сервисные. */
export const ERROR_CODES = [
  ...RULE_ERROR_CODES,
  /** Payload не прошёл Zod-валидацию. */
  'invalid_payload',
  /** Пакет или участник не найдены (или токен неверный при resume). */
  'not_found',
  /** Комнаты с таким кодом нет: неверный код или сервер перезапускался и комната пропала. */
  'room_not_found',
  /** Нет прав: событие хоста от не-хоста, чужая роль. */
  'forbidden',
  'internal',
] as const;
export const ErrorCode = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const AckError = z.object({ code: ErrorCode, message: z.string() });
export type AckError = z.infer<typeof AckError>;

/** Ответ через acknowledgement. */
export type Ack<T> = { ok: true; data: T } | { ok: false; error: AckError };

export function ackOk<T>(data: T): Ack<T> {
  return { ok: true, data };
}

export function ackError(code: ErrorCode, message: string): Ack<never> {
  return { ok: false, error: { code, message } };
}

/**
 * Ожидаемая ошибка сценария. Сервисы бросают её (или оборачивают RuleError), `handle()` превращает в
 * ack с этим кодом. Сообщение показывается пользователю: без внутренних деталей.
 */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}
