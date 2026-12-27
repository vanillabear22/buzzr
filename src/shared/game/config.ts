/** Константы игры (см. docs/game-rules.md). Время передаётся в миллисекундах. Настраиваемые времена — в `DEFAULT_SETTINGS` (state.ts). */

export const MAX_PLAYERS = 8;
/** Число цветов игроков; цвет — индекс 0..PLAYER_COLOR_COUNT-1. */
export const PLAYER_COLOR_COUNT = 8;
export const PLAYER_NAME_MAX_LENGTH = 24;

export const ROOM_CODE_LENGTH = 4;
/** Заглавные латинские буквы без похожих (I, L, O). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';

/** Окно одновременных нажатий кнопки. */
export const BUZZ_WINDOW_MS = 30;
/** Сколько показываем тему и цену выбранного вопроса перед самим вопросом. */
export const QUESTION_INTRO_MS = 1500;
/** При автоведущем экран, не сообщивший о конце звука или видео, дольше не ждут. */
export const MAX_SHOW_MS = 3 * 60_000;
/** Фальстарт: кнопка игрока не принимается столько после активации. */
export const FALSE_START_PENALTY_MS = 1000;
/** Максимальная длина письменного ответа игрока (финал, групповой вопрос, ответ при автоведущем). */
export const FINAL_ANSWER_MAX_LENGTH = 200;
/** Глубина истории для undo. */
export const UNDO_HISTORY_DEPTH = 50;

/** Отношение ИИ-ведущего к игроку — от −5 до +5, причина — до 300 знаков. */
export const ATTITUDE_LIMIT = 5;
export const ATTITUDE_NOTE_MAX_LENGTH = 300;
/** Сообщение игрока ведущему. */
export const SAY_MAX_LENGTH = 200;
