/** Число колонок полосы счёта: до пяти игроков в один ряд, дальше два ряда. */
export function scoreboardColumns(count: number): number {
  return count <= 5 ? Math.max(1, count) : Math.ceil(count / 2);
}
