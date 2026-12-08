/** Константы игры (см. docs/game-rules.md). Время передаётся в миллисекундах. */

export const MAX_PLAYERS = 8;
/** Число цветов игроков; цвет — индекс 0..PLAYER_COLOR_COUNT-1. */
export const PLAYER_COLOR_COUNT = 8;
export const PLAYER_NAME_MAX_LENGTH = 24;

export const ROOM_CODE_LENGTH = 4;
/** Заглавные латинские буквы без похожих (I, L, O). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';

/** Окно одновременных нажатий кнопки. */
export const BUZZ_WINDOW_MS = 30;
/** Фальстарт: кнопка игрока не принимается столько после активации. */
export const FALSE_START_PENALTY_MS = 1000;
/** Нет нажатий за это время после активации кнопок → показ ответа. */
export const BUZZ_TIMEOUT_MS = 7000;
/** Таймер ответа, только для отображения. */
export const ANSWER_TIME_MS = 20000;
export const STAKE_TURN_MS = 30000;
export const FINAL_REMOVE_MS = 30000;
export const FINAL_STAKE_MS = 30000;
export const FINAL_ANSWER_MS = 60000;
/** Максимальная длина текстового ответа игрока в финале. */
export const FINAL_ANSWER_MAX_LENGTH = 200;
/** Глубина истории для undo. */
export const UNDO_HISTORY_DEPTH = 50;
