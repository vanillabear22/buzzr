import type { ScreenContentItem } from '../../../shared/game/index.ts';
import { blocksNext } from './sequence.ts';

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

const isText = (item: ScreenContentItem) => item.kind === 'text';
const isPicture = (item: ScreenContentItem) => item.kind === 'image' || item.kind === 'video';

/**
 * Что остаётся на экране от прошлых групп: текст — до следующего текста, картинка — до следующей картинки или видео.
 * Досмотренное видео не возвращаем, неблокирующее аудио продолжает играть.
 */
function carried(items: readonly ScreenContentItem[], start: number): Set<number> {
  const kept = new Set<number>();
  const past = items.slice(0, start);
  for (const [index, item] of past.entries()) if (item.kind === 'audio' && !item.waitForFinish) kept.add(index);
  for (const match of [isText, isPicture]) {
    if (items.slice(start).some(match)) continue;
    const last = past.findLastIndex(match);
    for (let index = last; index >= 0 && (index === last || !blocksNext(items, index)); index--) {
      const item = items[index];
      if (item && match(item) && item.kind !== 'video') kept.add(index);
    }
  }
  return kept;
}

const textKey = (text: string) => text.trim().toLowerCase();

/**
 * Раскладка контента по ролям на экране. Элементы `html` не поддерживаются и пропускаются.
 * Текст, который уже есть в `answers`, не повторяется: авторы пакетов часто дублируют ответ в контенте ответа.
 */
export function layoutContent(items: readonly ScreenContentItem[], start = 0, answers: readonly string[] = []): ContentLayout {
  const shown = new Set(answers.map(textKey));
  const kept = carried(items, start);
  const layout: ContentLayout = { texts: [], replics: [], visuals: [], audios: [], backgroundAudios: [] };
  for (const [index, item] of items.entries()) {
    if (index < start && !kept.has(index)) continue;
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
