import { m } from '../i18n/index.ts';
/**
 * Цвет игрока — индекс 0–7. Классы перечислены целиком, чтобы Tailwind их увидел.
 * Текст на цвете игрока всегда `text-ink`.
 */
const PLAYER_BG = [
  'bg-player-1',
  'bg-player-2',
  'bg-player-3',
  'bg-player-4',
  'bg-player-5',
  'bg-player-6',
  'bg-player-7',
  'bg-player-8',
] as const;

const PLAYER_TEXT = [
  'text-player-1',
  'text-player-2',
  'text-player-3',
  'text-player-4',
  'text-player-5',
  'text-player-6',
  'text-player-7',
  'text-player-8',
] as const;

/** Подписи сверены с оттенками из PLAYER_HEX. */
export const playerColorNames = (): readonly string[] => [
  m.common_color_1(), m.common_color_2(), m.common_color_3(), m.common_color_4(),
  m.common_color_5(), m.common_color_6(), m.common_color_7(), m.common_color_8(),
];

/** Те же цвета, что --color-player-1…8 в index.css (синхронность проверяет player-colors.test.ts). */
export const PLAYER_HEX = ['#f24d2e', '#f4a826', '#f0f150', '#58d2a5', '#8bfed4', '#8176f5', '#b6a1fa', '#be6da1'] as const;

function at<T>(list: readonly T[], color: number): T {
  return list[((color % list.length) + list.length) % list.length] as T;
}

export const playerBg = (color: number) => at(PLAYER_BG, color);
export const playerText = (color: number) => at(PLAYER_TEXT, color);
export const playerColorName = (color: number) => at(playerColorNames(), color);
export const playerHex = (color: number) => at(PLAYER_HEX, color);
