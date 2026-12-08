/** Секунды для показа: округляем вверх, чтобы 0 был только по истечении. */
export function secondsLeft(remainingMs: number): number {
  return Math.ceil(remainingMs / 1000);
}

/** Время вышло: вместо «0 с» показываем подпись. */
export function isTimeUp(remainingMs: number): boolean {
  return remainingMs <= 0;
}
