/** Миллисекунды → «мм:сс», округляя вверх: 0:00 только по истечении. Часы не обрезаются (90 минут → 90:00). */
export function formatClock(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
