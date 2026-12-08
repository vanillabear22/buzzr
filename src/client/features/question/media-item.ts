import type { ScreenContentItem } from '../../../shared/game/index.ts';

/** Элемент контента вопроса, кроме текста: изображение, аудио, видео. */
export type MediaItem = Exclude<ScreenContentItem, { kind: 'text' }>;
