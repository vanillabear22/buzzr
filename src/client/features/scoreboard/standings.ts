import type { PlayerPublic } from '../../../shared/game/index.ts';

export interface Standing {
  player: PlayerPublic;
  /** Место: игроки с равным счётом делят место. */
  rank: number;
}

/** По убыванию счёта; при равенстве — порядок входа в комнату. */
export function sortStandings(players: readonly PlayerPublic[]): Standing[] {
  const sorted = players.map((player, index) => ({ player, index })).sort((a, b) => b.player.score - a.player.score || a.index - b.index);
  let rank = 0;
  let prev: number | null = null;
  return sorted.map(({ player }, i) => {
    if (prev === null || player.score !== prev) rank = i + 1;
    prev = player.score;
    return { player, rank };
  });
}

/** 1500 → «1 500», -200 → «−200» (неразрывные пробелы). */
export function formatScore(score: number): string {
  const digits = Math.abs(Math.trunc(score)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return score < 0 ? `−${digits}` : digits;
}
