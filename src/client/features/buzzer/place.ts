/** Место игрока: 1 + число игроков с большим счётом (при равенстве место общее). */
export function placeOf(players: readonly { id: string; score: number }[], playerId: string): number {
  const me = players.find((player) => player.id === playerId);
  if (!me) return players.length;
  return 1 + players.filter((player) => player.score > me.score).length;
}
