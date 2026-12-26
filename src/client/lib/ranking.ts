/** При равном счёте игроки делят место, сохраняя порядок входа в комнату. Скрытый счёт (`null`) — как 0. */
export function sortStandings<T extends { score: number | null }>(players: readonly T[]) {
  const sorted = [...players].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  let rank = 0;
  return sorted.map((player, index) => {
    if (player.score !== sorted[index - 1]?.score) rank = index + 1;
    return { player, rank };
  });
}

/** Место игрока по id; при равном счёте место общее. Нет такого игрока — последнее место (`players.length`). */
export function placeOf(players: readonly { id: string; score: number | null }[], playerId: string): number {
  const found = sortStandings(players).find((entry) => entry.player.id === playerId);
  return found ? found.rank : players.length;
}

/** Число колонок сетки игроков или тем: до пяти в один ряд, дальше два ряда. */
export function gridColumns(count: number): number {
  return count <= 5 ? Math.max(1, count) : Math.ceil(count / 2);
}
