import type { ScreenContentItem } from '../../../shared/game/index.ts';

type MediaItem = Exclude<ScreenContentItem, { kind: 'text' }>;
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
  /** Есть ли звук (аудио или видео): тогда нужна кнопка «Включить звук». */
  hasSound: boolean;
}

const isVisual = (item: MediaItem): item is VisualItem => item.kind === 'image' || item.kind === 'video';
const isAudio = (item: MediaItem): item is AudioItem => item.kind === 'audio';

/** Раскладка контента по ролям на экране. Элементы `html` не поддерживаются и пропускаются. */
export function layoutContent(items: readonly ScreenContentItem[], start = 0): ContentLayout {
  const layout: ContentLayout = { texts: [], replics: [], visuals: [], audios: [], backgroundAudios: [], hasSound: false };
  for (const [index, item] of items.entries()) {
    // Неблокирующее аудио продолжает играть при смене группы.
    if (index < start && (item.kind !== 'audio' || item.waitForFinish)) continue;
    if (item.kind === 'text') {
      if (item.placement === 'replic') layout.replics.push(item.text);
      else layout.texts.push(item.text);
    } else if (isVisual(item)) {
      layout.visuals.push({ ...item, index });
      if (item.kind === 'video') layout.hasSound = true;
    } else if (isAudio(item)) {
      if (item.placement === 'background') layout.backgroundAudios.push({ ...item, index });
      else layout.audios.push({ ...item, index });
      layout.hasSound = true;
    }
  }
  return layout;
}
