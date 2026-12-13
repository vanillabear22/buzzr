import { m } from '../i18n/index.ts';
import { ackSchema, type AckData, type ClientEventName, type ClientPayload, type ErrorCode } from '../../shared/protocol/index.ts';

/** Ошибка вызова события: код из протокола либо локальный (нет ответа, неверный ответ). */
export type CallErrorCode = ErrorCode | 'timeout' | 'bad_response';

export class CallError extends Error {
  readonly code: CallErrorCode;

  constructor(code: CallErrorCode, message: string) {
    super(message);
    this.name = 'CallError';
    this.code = code;
  }
}

/** Отправка события и ожидание сырого ack. Реализация поверх сокета лежит в socket.ts. */
export type Send = (event: ClientEventName, payload: unknown) => Promise<unknown>;

export type Caller = <E extends ClientEventName>(event: E, payload: ClientPayload<E>) => Promise<AckData<E>>;

/** Тексты ошибок по коду: сервер присылает только код. */
const MESSAGES: Record<CallErrorCode, () => string> = {
  room_full: m.error_room_full,
  not_in_lobby: m.error_not_in_lobby,
  player_not_found: m.error_player_not_found,
  participant_not_found: m.error_participant_not_found,
  already_joined: m.error_already_joined,
  not_playing: m.error_not_playing,
  wrong_phase: m.error_wrong_phase,
  not_your_turn: m.error_not_your_turn,
  question_not_found: m.error_question_not_found,
  question_played: m.error_question_played,
  cannot_buzz: m.error_cannot_buzz,
  buzz_closed: m.error_buzz_closed,
  single_answerer: m.error_single_answerer,
  false_start: m.error_false_start,
  no_pack: m.error_no_pack,
  no_players: m.error_no_players,
  nothing_to_undo: m.error_nothing_to_undo,
  invalid_target: m.error_invalid_target,
  invalid_price: m.error_invalid_price,
  invalid_bid: m.error_invalid_bid,
  invalid_stake: m.error_invalid_stake,
  not_participant: m.error_not_participant,
  host_disconnected: m.error_host_disconnected,
  player_connected: m.error_player_connected,
  player_busy: m.error_player_busy,
  invalid_payload: m.error_invalid_payload,
  not_found: m.error_not_found,
  pack_not_found: m.error_pack_not_found,
  address_not_found: m.error_address_not_found,
  pack_importing: m.error_pack_importing,
  pack_changed: m.error_pack_changed,
  host_not_local: m.error_host_not_local,
  room_not_found: m.error_room_not_found,
  forbidden: m.error_forbidden,
  claim_pending: m.error_claim_pending,
  screen_key_invalid: m.error_screen_key_invalid,
  // импорт пакета из истории: те же тексты, что у загрузки файла
  not_zip: m.upload_not_zip,
  too_large: m.upload_too_large,
  no_content_xml: m.upload_no_content_xml,
  invalid_xml: m.upload_invalid_xml,
  no_package_root: m.upload_no_package_root,
  unsupported_version: m.upload_unsupported_version,
  invalid_package: m.upload_invalid_package,
  empty_package: m.upload_empty_package,
  internal: m.error_internal,
  timeout: m.error_timeout,
  bad_response: m.error_bad_response,
};

function errorMessage(code: CallErrorCode): string {
  return MESSAGES[code]();
}

export function describeError(error: unknown): string {
  if (error instanceof CallError) return errorMessage(error.code);
  return errorMessage('internal');
}

/**
 * Вызывает событие и разбирает ответ схемой `ackSchema`.
 * Возвращает `data` или бросает CallError с кодом.
 */
export function createCaller(send: Send): Caller {
  return async (event, payload) => {
    let raw: unknown;
    try {
      raw = await send(event, payload);
    } catch {
      throw new CallError('timeout', errorMessage('timeout'));
    }
    const parsed = ackSchema(event).safeParse(raw);
    if (!parsed.success) throw new CallError('bad_response', errorMessage('bad_response'));
    if (!parsed.data.ok) throw new CallError(parsed.data.error.code, errorMessage(parsed.data.error.code));
    return parsed.data.data as never;
  };
}

/** Ошибка вызова с этим кодом: `isCallError(e, 'room_not_found')`. */
export function isCallError(error: unknown, code: CallErrorCode): boolean {
  return error instanceof CallError && error.code === code;
}
