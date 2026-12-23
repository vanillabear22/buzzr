/**
 * Смещение часов сервера относительно локальных по одному замеру: ответ шёл примерно половину RTT
 * (connection, З12). `sentAt`, `receivedAt` — локальное время отправки и получения ответа.
 */
export function clockOffset(serverNow: number, sentAt: number, receivedAt: number): number {
  return serverNow + (receivedAt - sentAt) / 2 - receivedAt;
}

/** Миллисекунды → «мм:сс», округляя вверх: 0:00 только по истечении. Часы не обрезаются (90 минут → 90:00). */
export function formatClock(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Секунды медиа → «м:сс», вниз до целой секунды (позиция плеера, длительность клипа). */
export function formatSeconds(seconds: number): string {
  return formatClock(Math.floor(seconds) * 1000);
}
