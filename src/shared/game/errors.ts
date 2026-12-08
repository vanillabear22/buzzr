import { z } from 'zod';

/** Нарушения правил игры, которые возвращает `reduce`. */
export const RULE_ERROR_CODES = [
  /** Игроков уже MAX_PLAYERS. */
  'room_full',
  /** Действие допустимо только в лобби. */
  'not_in_lobby',
  'player_not_found',
  /** Нет ни игрока, ни зрителя с таким id. */
  'participant_not_found',
  /** Игрок или зритель с таким id уже есть. */
  'already_joined',
  /** Игра ещё не началась. */
  'not_playing',
  /** Действие недопустимо в текущей фазе или шаге. */
  'wrong_phase',
  /** Выбирать вопрос может только игрок с ходом. */
  'not_your_turn',
  'question_not_found',
  'question_played',
  /** Игрок не может нажать кнопку (уже нажимал или ответил неверно). */
  'cannot_buzz',
  /** Окно нажатия закрыто: никто не нажал за BUZZ_TIMEOUT_MS. */
  'buzz_closed',
  /** На вопрос отвечает один игрок (аукцион, кот в мешке): кнопка не нужна. */
  'single_answerer',
  /** Штраф за фальстарт ещё действует. */
  'false_start',
  'no_pack',
  'no_players',
  'nothing_to_undo',
  /** Недопустимая цель передачи вопроса (себе при `exceptCurrent`, несуществующий игрок). */
  'invalid_target',
  /** Цена не из списка допустимых. */
  'invalid_price',
  /** Недопустимая ставка аукциона (меньше минимума, больше счёта, пас на первой ставке). */
  'invalid_bid',
  /** Недопустимая ставка финала (вне 1…счёт). */
  'invalid_stake',
  /** Игрок не участвует в финале. */
  'not_participant',
] as const;
export const RuleErrorCode = z.enum(RULE_ERROR_CODES);
export type RuleErrorCode = z.infer<typeof RuleErrorCode>;

/** Только код: текст для пользователя подбирает клиент. */
export interface RuleError {
  code: RuleErrorCode;
}
