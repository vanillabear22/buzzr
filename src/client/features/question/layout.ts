import type { ScreenContentItem } from '../../../shared/game/index.ts';

/** Элемент контента вопроса, кроме текста: изображение, аудио, видео. */
export type MediaItem = Exclude<ScreenContentItem, { kind: 'text' }>;

type VisualItem = MediaItem & { kind: 'image' | 'video' };
type AudioItem = MediaItem & { kind: 'audio' };
type Indexed<T extends MediaItem> = T & { index: number };

export interface ContentLayout {
  /** Текст вопроса, который показывается на экране (в порядке контента). */
  texts: string[];
  /** Реплики ведущего: показываются мелко, не как основной текст. */
  replics: string[];
  /** Изображения и видео по порядку. */
  visuals: Indexed<VisualItem>[];
  /** Аудио с видимым блоком. */
  audios: Indexed<AudioItem>[];
  /** Аудио без блока: играет фоном. */
  backgroundAudios: Indexed<AudioItem>[];
}

const isVisual = (item: MediaItem): item is VisualItem => item.kind === 'image' || item.kind === 'video';
const isAudio = (item: MediaItem): item is AudioItem => item.kind === 'audio';

/**
 * С какого элемента показывать текст и картинки. Звук экран не меняет: если в группе с `start` только он,
 * остаётся предыдущая группа.
 */
function screenStart(items: readonly ScreenContentItem[], start: number, end = items.length): number {
  if (start === 0 || items.slice(start, end).some((item) => item.kind !== 'audio' && item.kind !== 'html')) return start;
  const previous = items.findLastIndex((item, index) => index < start - 1 && item.kind !== 'html' && item.waitForFinish) + 1;
  return screenStart(items, previous, start);
}

const textKey = (text: string) => text.trim().toLowerCase();

/**
 * Раскладка контента по ролям на экране. Элементы `html` не поддерживаются и пропускаются.
 * Текст, который уже есть в `answers`, не повторяется: авторы пакетов часто дублируют ответ в контенте ответа.
 */
export function layoutContent(items: readonly ScreenContentItem[], start = 0, answers: readonly string[] = []): ContentLayout {
  const shown = new Set(answers.map(textKey));
  const screenFrom = screenStart(items, start);
  const layout: ContentLayout = { texts: [], replics: [], visuals: [], audios: [], backgroundAudios: [] };
  for (const [index, item] of items.entries()) {
    if (index < start) {
      // Неблокирующее аудио продолжает играть при смене группы, досмотренное видео не возвращаем.
      const stays = item.kind === 'audio' ? !item.waitForFinish : item.kind !== 'video' && index >= screenFrom;
      if (!stays) continue;
    }
    if (item.kind === 'text') {
      if (shown.has(textKey(item.text))) continue;
      if (item.placement === 'replic') layout.replics.push(item.text);
      else layout.texts.push(item.text);
    } else if (isVisual(item)) {
      layout.visuals.push({ ...item, index });
    } else if (isAudio(item)) {
      if (item.placement === 'background') layout.backgroundAudios.push({ ...item, index });
      else layout.audios.push({ ...item, index });
    }
  }
  return layout;
}
