/**
 * Цвет игрока — индекс 0–7. Классы перечислены целиком, чтобы Tailwind их увидел.
 * Текст на цвете игрока всегда `text-ink`.
 */
export const PLAYER_BG = [
  'bg-player-1',
  'bg-player-2',
  'bg-player-3',
  'bg-player-4',
  'bg-player-5',
  'bg-player-6',
  'bg-player-7',
  'bg-player-8',
] as const;

export const PLAYER_TEXT = [
  'text-player-1',
  'text-player-2',
  'text-player-3',
  'text-player-4',
  'text-player-5',
  'text-player-6',
  'text-player-7',
  'text-player-8',
] as const;

export const PLAYER_COLOR_NAMES = ['коралловый', 'оранжевый', 'жёлтый', 'салатовый', 'бирюзовый', 'голубой', 'фиолетовый', 'розовый'] as const;

function at<T>(list: readonly T[], color: number): T {
  return list[((color % list.length) + list.length) % list.length] as T;
}

export const playerBg = (color: number) => at(PLAYER_BG, color);
export const playerText = (color: number) => at(PLAYER_TEXT, color);
export const playerColorName = (color: number) => at(PLAYER_COLOR_NAMES, color);
