import { acceptsPrice } from '../../shared/game/index.ts';
import type { PriceRange } from '../../shared/pack/index.ts';

const MAX_BUTTONS = 10;

/** Цены кота кнопками (макет Sp-*-Cat-Price); `null` — вариантов слишком много, нужно поле ввода. */
export function priceOptions(range: PriceRange): number[] | null {
  const { min, max, step } = range;
  if (min === max) return [min];
  if (step <= 0 || step >= max - min) return [min, max];
  const count = Math.floor((max - min) / step) + 1;
  if (count + 1 > MAX_BUTTONS) return null;
  const prices = Array.from({ length: count }, (_, i) => min + i * step);
  // max мог не попасть в шаг, но его всегда можно выбрать
  if (prices.at(-1) !== max && acceptsPrice(range, max)) prices.push(max);
  return prices;
}
