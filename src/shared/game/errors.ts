/** Нарушения правил игры, которые возвращает `reduce`. */
export const RULE_ERROR_CODES = [
  /** Игроков уже MAX_PLAYERS. */
  'room_full',
  /** Действие допустимо только в лобби. */
  'not_in_lobby',
  'player_not_found',
  /** Нет игрока с таким id. */
  'participant_not_found',
  /** Игрок с таким id уже есть. */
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
  /** Ведущий отключился: игра на паузе, действие игрока ждёт его возврата. */
  'host_disconnected',
  /** Вне лобби удалить можно только отключённого игрока. */
  'player_connected',
  /** Игрок участвует в текущем шаге: сначала его нужно довести. */
  'player_busy',
] as const;
type RuleErrorCode = (typeof RULE_ERROR_CODES)[number];

/** Только код: текст для пользователя подбирает клиент. */
export interface RuleError {
  code: RuleErrorCode;
}
