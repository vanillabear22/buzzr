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

/** Тексты по-русски: сообщение сервера не показываем, оно может быть техническим. */
const MESSAGES: Record<CallErrorCode, string> = {
  room_full: 'В комнате нет свободных мест.',
  not_in_lobby: 'Игра уже началась.',
  player_not_found: 'Игрок не найден.',
  participant_not_found: 'Участник не найден.',
  already_joined: 'Вы уже в этой комнате.',
  not_playing: 'Игра ещё не началась.',
  wrong_phase: 'Сейчас это действие недоступно.',
  not_your_turn: 'Сейчас не ваш ход.',
  question_not_found: 'Такого вопроса нет.',
  question_played: 'Этот вопрос уже сыгран.',
  cannot_buzz: 'Вы уже не можете нажать кнопку.',
  false_start: 'Фальстарт: подождите секунду.',
  no_pack: 'Сначала загрузите пакет.',
  no_players: 'Нужен хотя бы один игрок.',
  nothing_to_undo: 'Нечего отменять.',
  invalid_target: 'Этому игроку вопрос отдать нельзя.',
  invalid_price: 'Такой цены нет.',
  invalid_bid: 'Такая ставка недопустима.',
  invalid_stake: 'Такая ставка недопустима.',
  not_participant: 'Вы не участвуете в финале.',
  invalid_payload: 'Данные не подошли. Проверьте ввод.',
  not_found: 'Не найдено. Обновите страницу.',
  room_not_found: 'Комната не найдена или закрыта. Попросите у ведущего новый код.',
  forbidden: 'Нет прав на это действие.',
  internal: 'Ошибка сервера. Попробуйте ещё раз.',
  timeout: 'Нет ответа от сервера. Проверьте соединение.',
  bad_response: 'Сервер прислал непонятный ответ. Обновите страницу.',
};

export function errorMessage(code: CallErrorCode): string {
  return MESSAGES[code];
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
