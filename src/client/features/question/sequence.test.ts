import { describe, expect, it } from 'vitest';
import type { ScreenContentItem } from '../../../shared/game/index.ts';
import { layoutContent } from './layout.ts';
import { contentSequence, optionsShown, readingTimeMs } from './sequence.ts';

const text = (value: string): Extract<ScreenContentItem, { kind: 'text' }> => ({
  kind: 'text',
  placement: 'screen',
  text: value,
});

const media = (kind: 'image' | 'video' | 'audio' | 'html', waitForFinish: boolean): ScreenContentItem => ({
  kind,
  placement: kind === 'audio' ? 'background' : 'screen',
  src: `file.${kind}`,
  url: `/media/file.${kind}`,
  waitForFinish,
});

describe('contentSequence', () => {
  it('заканчивает текущую группу ожидающим элементом', () => {
    const items = [text('До аудио'), media('audio', true), text('До видео'), media('video', true), text('После видео')];
    expect(contentSequence(items, 0)).toEqual({ waitingIndex: 1, end: 2 });
    expect(contentSequence(items, 2)).toEqual({ waitingIndex: 3, end: 4 });
    expect(contentSequence(items, 4)).toEqual({ waitingIndex: -1, end: 5 });
  });

  it('отслеживает повтор одного файла по позиции в вопросе', () => {
    const image = media('image', true);
    const items = [image, image, text('Два изображения показаны')];
    expect(contentSequence(items, 0).waitingIndex).toBe(0);
    expect(contentSequence(items, 1).waitingIndex).toBe(1);
  });

  it('не ждёт контент без waitForFinish и неподдерживаемый HTML', () => {
    const items = [text('Текст из старого пакета'), media('image', false), media('html', true), media('audio', false)];
    expect(contentSequence(items, 0)).toEqual({ waitingIndex: -1, end: items.length });
  });

  it('не ждёт последний поддерживаемый элемент', () => {
    const items = [media('audio', true), media('html', true)];
    expect(contentSequence(items, 0)).toEqual({ waitingIndex: -1, end: items.length });
  });

  it('ждёт реплику с waitForFinish', () => {
    const replic = { ...text('Реплика перед изображением'), placement: 'replic', waitForFinish: true } as const;
    expect(contentSequence([replic, media('image', false)], 0)).toEqual({ waitingIndex: 0, end: 1 });
  });

  it('заменяет три изображения по очереди, затем показывает подсказку и сохраняет фоновый звук', () => {
    const image = media('image', true);
    const items = [media('audio', false), image, image, image, text('Подсказка')];

    for (const [start, imageIndex] of [[0, 1], [2, 2], [3, 3]] as const) {
      const { end } = contentSequence(items, start);
      const layout = layoutContent(items.slice(0, end), start);
      expect(layout.visuals.map((visual) => visual.index)).toEqual([imageIndex]);
      expect(layout.backgroundAudios.map((audio) => audio.index)).toEqual([0]);
      expect(layout.texts).toEqual([]);
    }

    const { end } = contentSequence(items, 4);
    const layout = layoutContent(items.slice(0, end), 4);
    expect(layout.visuals).toEqual([]);
    expect(layout.backgroundAudios.map((audio) => audio.index)).toEqual([0]);
    expect(layout.texts).toEqual(['Подсказка']);
  });
});

describe('optionsShown', () => {
  const items = [media('video', true), text('Вопрос')];

  it('ждёт последний элемент контента, затем показывает варианты по одному', () => {
    expect(optionsShown(items, 0, false)).toBe('hidden');
    expect(optionsShown(items, 1, false)).toBe('stagger');
    expect(optionsShown([text('Вопрос')], 0, false)).toBe('stagger');
  });

  it('кнопки открыты раньше — варианты видны сразу', () => {
    expect(optionsShown(items, 0, true)).toBe('now');
    expect(optionsShown(items, 1, true)).toBe('now');
  });
});

describe('readingTimeMs', () => {
  it('использует время из пакета или рассчитывает паузу по длине текста', () => {
    expect(readingTimeMs({ ...text('Текст'), durationSec: 2 })).toBe(2000);
    expect(readingTimeMs(text('Короткий текст'))).toBe(1000);
    expect(readingTimeMs(text('Текст '.repeat(20)))).toBe(6000);
  });
});
