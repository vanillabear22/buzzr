/** Сумма изменений счёта за текущий вопрос по игрокам (игрок мог ответить и неверно, и снова). */
export function questionDeltas(results: readonly { playerId: string; delta: number }[]): Map<string, number> {
  const deltas = new Map<string, number>();
  for (const { playerId, delta } of results) deltas.set(playerId, (deltas.get(playerId) ?? 0) + delta);
  return deltas;
}
