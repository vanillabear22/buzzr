import { isAwaitedClip, readingTimeMs, screenReportsShown, type ScreenContentItem } from '../../../shared/game/index.ts';

/**
 * Держит ли элемент показ следующих. Звук и видео доигрывают до конца, текст перед ними дочитывают,
 * картинку показывают до следующей картинки или видео. Текст и картинка друг другу не мешают и стоят рядом.
 */
export function blocksNext(items: readonly ScreenContentItem[], index: number): boolean {
  const item = items[index];
  if (!item || item.kind === 'html' || !item.waitForFinish) return false;
  if (isAwaitedClip(item)) return true;
  const rest = items.slice(index + 1).filter((next) => next.kind !== 'html');
  if (item.kind === 'text') return rest[0]?.kind === 'audio' || rest[0]?.kind === 'video';
  const next = rest.find(({ kind }) => kind !== 'text');
  return next?.kind === 'image' || next?.kind === 'video';
}

/** Текущая группа заканчивается на первом элементе, который ещё нужно показать или проиграть; у последней `end` — конец контента. */
export function contentSequence(items: readonly ScreenContentItem[], start: number) {
  const waitingIndex = items.findIndex((_, index) => index >= start && blocksNext(items, index));
  const last = waitingIndex === -1 || items.slice(waitingIndex + 1).every((item) => item.kind === 'html');
  return { waitingIndex, end: last ? items.length : waitingIndex + 1 };
}

/** Экран сообщает серверу, что показал всё: вопрос со звуком или видео до конца либо такой же ответ. Кадры ведёт сервер. */
export function reportsShown(items: readonly ScreenContentItem[], answer: boolean, frames: boolean): boolean {
  return answer ? items.some(isAwaitedClip) : !frames && screenReportsShown(items);
}

/** Сколько читать тексты группы, прежде чем идти дальше; `null` — группу держит картинка, звук или видео. */
export function groupReadingMs(items: readonly ScreenContentItem[], { start, end, waitingIndex }: { start: number; end: number; waitingIndex: number }): number | null {
  return waitingIndex === -1 || items[waitingIndex]?.kind === 'text' ? readingTimeMs(items.slice(start, end)) : null;
}

/**
 * Варианты ответа появляются за вопросом: по одному, когда на экране последний элемент контента.
 * `last` — последний элемент уже виден. `now` — кнопки уже открыты или игрок отвечает: видны все сразу.
 */
export function optionsShown(last: boolean, now: boolean): 'hidden' | 'stagger' | 'now' {
  if (now) return 'now';
  return last ? 'stagger' : 'hidden';
}
