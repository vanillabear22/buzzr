/** Тёмные модули QR как один SVG-путь: по квадрату 1×1 на модуль. */
export function modulesToPath(size: number, data: ArrayLike<number>): string {
  const parts: string[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (data[row * size + col]) parts.push(`M${col} ${row}h1v1h-1z`);
    }
  }
  return parts.join('');
}
