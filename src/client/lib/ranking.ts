/** При равном счёте игроки делят место, сохраняя порядок входа в комнату. */
export function sortStandings<T extends { score: number }>(players: readonly T[]) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  let rank = 0;
  return sorted.map((player, index) => {
    if (player.score !== sorted[index - 1]?.score) rank = index + 1;
    return { player, rank };
  });
}

/** Место игрока по id; при равном счёте место общее. Нет такого игрока — последнее место (`players.length`). */
export function placeOf(players: readonly { id: string; score: number }[], playerId: string): number {
  const found = sortStandings(players).find((entry) => entry.player.id === playerId);
  return found ? found.rank : players.length;
}
