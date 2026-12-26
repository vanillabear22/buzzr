import type { ScreenContentItem } from '../../../shared/game/index.ts';

/** Текущая группа заканчивается на первом элементе, который ещё нужно показать или проиграть. */
export function contentSequence(items: readonly ScreenContentItem[], start: number) {
  const last = items.findLastIndex((item) => item.kind !== 'html');
  const waitingIndex = items.findIndex((item, index) =>
    index >= start && index < last && item.kind !== 'html' && item.waitForFinish,
  );
  return {
    waitingIndex,
    end: waitingIndex === -1 ? items.length : waitingIndex + 1,
  };
}

/**
 * Варианты ответа появляются за вопросом: по одному, когда на экране последний элемент контента.
 * `now` — кнопки уже открыты или игрок отвечает: видны все сразу.
 */
export function optionsShown(items: readonly ScreenContentItem[], start: number, now: boolean): 'hidden' | 'stagger' | 'now' {
  if (now) return 'now';
  return contentSequence(items, start).waitingIndex === -1 ? 'stagger' : 'hidden';
}

export function readingTimeMs(item: Extract<ScreenContentItem, { kind: 'text' }>): number {
  const defaultMs = Math.max(1000, item.text.length * 50);
  return item.durationSec ? item.durationSec * 1000 : defaultMs;
}
