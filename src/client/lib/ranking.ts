import type { PlayerPublic } from '../../shared/game/index.ts';

/** При равном счёте игроки делят место, сохраняя порядок входа в комнату. */
export function sortStandings(players: readonly PlayerPublic[]) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  let rank = 0;
  return sorted.map((player, index) => {
    if (player.score !== sorted[index - 1]?.score) rank = index + 1;
    return { player, rank };
  });
}
