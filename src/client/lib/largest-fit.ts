/** Наибольшее целое в `[min, max]`, при котором `fits` верно (если верно для большего, верно и для меньшего); иначе `null`. */
export function largestFit(min: number, max: number, fits: (size: number) => boolean): number | null {
  if (!fits(min)) return null;
  let low = min;
  let high = Math.max(min, max);
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
}
