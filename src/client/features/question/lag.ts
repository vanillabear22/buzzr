/** Отставание от первого нажатия: 120 → «+0,12 с». */
export function formatLag(lagMs: number): string {
  return `+${(Math.max(0, lagMs) / 1000).toFixed(2).replace('.', ',')} с`;
}
