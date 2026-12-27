/** Набранный ответ уходит сам, когда отсчёт дошёл до нуля, и только один раз. Свой экземпляр на каждую форму. */
export function createAutoSend(): (remainingMs: number | null, send: () => void) => void {
  let sent = false;
  return (remainingMs, send) => {
    if (sent || remainingMs === null || remainingMs > 0) return;
    sent = true;
    send();
  };
}
