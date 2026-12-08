export interface NumberSet {
  min: number;
  max: number;
  step: number;
}

const SINGLE = /^\d+$/;
const RANGE = /^\[(\d+);(\d+)\](?:\/(\d+))?$/;

/**
 * Разбирает NumberSet-строку SIGame: `N` → min=max=N, step=0; `[min;max]` → step=max-min;
 * `[min;max]/step`. Невалидная строка или min > max → `null`.
 */
export function parseNumberSet(source: string): NumberSet | null {
  const s = source.trim();
  if (SINGLE.test(s)) {
    const n = Number(s);
    return Number.isSafeInteger(n) ? { min: n, max: n, step: 0 } : null;
  }
  const match = RANGE.exec(s);
  if (!match) return null;
  const min = Number(match[1]);
  const max = Number(match[2]);
  const step = match[3] === undefined ? max - min : Number(match[3]);
  if (![min, max, step].every(Number.isSafeInteger) || min > max) return null;
  return { min, max, step };
}
