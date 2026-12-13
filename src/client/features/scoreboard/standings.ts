
/** Победители (все с первым местом) и остальные игроки в порядке мест. */
export function podium<T extends { rank: number }>(standings: readonly T[]): { winners: T[]; rest: T[] } {
  return { winners: standings.filter((s) => s.rank === 1), rest: standings.filter((s) => s.rank !== 1) };
}

/** Число колонок полосы счёта: до пяти игроков в один ряд, дальше два ряда. */
export function scoreboardColumns(count: number): number {
  return count <= 5 ? Math.max(1, count) : Math.ceil(count / 2);
}
