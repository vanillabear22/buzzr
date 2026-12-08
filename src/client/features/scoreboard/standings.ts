/** 1500 → «1 500», -200 → «−200» (неразрывные пробелы). */
export function formatScore(score: number): string {
  const digits = Math.abs(Math.trunc(score)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return score < 0 ? `−${digits}` : digits;
}
