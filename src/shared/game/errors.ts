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
  /** Штраф за фальстарт ещё действует. */
  'false_start',
  'no_pack',
  'no_players',
  'nothing_to_undo',
] as const;
export const RuleErrorCode = z.enum(RULE_ERROR_CODES);
export type RuleErrorCode = z.infer<typeof RuleErrorCode>;

export interface RuleError {
  code: RuleErrorCode;
  /** Сообщение для пользователя, по-русски. */
  message: string;
}
