import { z } from 'zod';

/** Нарушения правил игры, которые возвращает `reduce`. На этапе 3 список расширяется. */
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
] as const;
export const RuleErrorCode = z.enum(RULE_ERROR_CODES);
export type RuleErrorCode = z.infer<typeof RuleErrorCode>;

export interface RuleError {
  code: RuleErrorCode;
  /** Сообщение для пользователя, по-русски. */
  message: string;
}
