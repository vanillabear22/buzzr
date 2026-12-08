import type { ScreenContentItem } from '../../../shared/game/index.ts';

type MediaItem = Exclude<ScreenContentItem, { kind: 'text' }>;
export type VisualItem = MediaItem & { kind: 'image' | 'video' };
export type AudioItem = MediaItem & { kind: 'audio' };

export interface ContentLayout {
  /** Текст вопроса, который показывается на экране (в порядке контента). */
  texts: string[];
  /** Реплики ведущего: показываются мелко, не как основной текст. */
  replics: string[];
  /** Изображения и видео по порядку. */
  visuals: VisualItem[];
  /** Аудио с видимым блоком. */
  audios: AudioItem[];
  /** Аудио без блока: играет фоном. */
  backgroundAudios: AudioItem[];
  /** Есть ли звук (аудио или видео): тогда нужна кнопка «Включить звук». */
  hasSound: boolean;
}

const isVisual = (item: MediaItem): item is VisualItem => item.kind === 'image' || item.kind === 'video';
const isAudio = (item: MediaItem): item is AudioItem => item.kind === 'audio';

/** Раскладка контента по ролям на экране. Элементы `html` не поддерживаются и пропускаются. */
export function layoutContent(items: readonly ScreenContentItem[]): ContentLayout {
  const layout: ContentLayout = { texts: [], replics: [], visuals: [], audios: [], backgroundAudios: [], hasSound: false };
  for (const item of items) {
    if (item.kind === 'text') {
      if (item.placement === 'replic') layout.replics.push(item.text);
      else layout.texts.push(item.text);
    } else if (isVisual(item)) {
      layout.visuals.push(item);
      if (item.kind === 'video') layout.hasSound = true;
    } else if (isAudio(item)) {
      if (item.placement === 'background') layout.backgroundAudios.push(item);
      else layout.audios.push(item);
      layout.hasSound = true;
    }
  }
  return layout;
}
