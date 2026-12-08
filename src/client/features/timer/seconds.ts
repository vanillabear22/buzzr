/** Секунды для показа: округляем вверх, чтобы 0 был только по истечении. */
export function secondsLeft(remainingMs: number): number {
  return Math.ceil(remainingMs / 1000);
}
