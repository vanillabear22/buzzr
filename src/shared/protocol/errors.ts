import { z } from 'zod';
import { RULE_ERROR_CODES } from '../game/index.ts';
import { SIQ_IMPORT_ERROR_CODES } from '../siq/report.ts';

/** Коды ошибок сокета: правила игры + транспортные и сервисные. */
export const ERROR_CODES = [
  ...RULE_ERROR_CODES,
  /** Импорт пакета из истории не удался по причине в файле — те же коды, что у загрузки. */
  ...SIQ_IMPORT_ERROR_CODES,
  /** Payload не прошёл Zod-валидацию. */
  'invalid_payload',
  /** Участник не найден (или токен неверный при resume). */
  'not_found',
  /** Пакет не найден в библиотеке. */
  'pack_not_found',
  /** Адреса нет в списке адресов сервера. */
  'address_not_found',
  /** Пакет ещё загружается. */
  'pack_importing',
  /** Пакет загружается или изменился перед стартом. */
  'pack_changed',
  /** Пульт открывается только на компьютере, где запущена игра. */
  'host_not_local',
  /** Комнаты с таким кодом нет: неверный код или сервер перезапускался и комната пропала. */
  'room_not_found',
  /** Экран без ключа или с чужим ключом: открывается только по ссылке с пульта. */
  'screen_key_invalid',
  /** Нет прав: событие хоста от не-хоста, чужая роль. */
  'forbidden',
  /** На этого игрока уже есть запрос «Это я», ждёт решения ведущего. */
  'claim_pending',
  'internal',
] as const;
export const ErrorCode = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const AckError = z.object({ code: ErrorCode });
export type AckError = z.infer<typeof AckError>;

/** Ответ через acknowledgement. */
export type Ack<T> = { ok: true; data: T } | { ok: false; error: AckError };

export function ackOk<T>(data: T): Ack<T> {
  return { ok: true, data };
}

export function ackError(code: ErrorCode): Ack<never> {
  return { ok: false, error: { code } };
}

/**
 * Ожидаемая ошибка сценария. Сервисы бросают её (или оборачивают RuleError), `handle()` превращает в
 * ack с этим кодом. Текст для пользователя подбирает клиент по коду; в `message` лежит сам код (для логов).
 */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode) {
    super(code);
    this.name = 'AppError';
    this.code = code;
  }
}
