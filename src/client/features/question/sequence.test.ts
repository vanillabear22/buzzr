import { describe, expect, it } from 'vitest';
import { readingTimeMs, type ScreenContentItem } from '../../../shared/game/index.ts';
import { layoutContent } from './layout.ts';
import { contentSequence, groupReadingMs, optionsShown, reportsShown } from './sequence.ts';

const text = (value: string, waitForFinish = true): Extract<ScreenContentItem, { kind: 'text' }> => ({
  kind: 'text',
  placement: 'screen',
  text: value,
  waitForFinish,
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
    const items = [text('До аудио', false), media('audio', true), text('До видео', false), media('video', true), text('После видео')];
    expect(contentSequence(items, 0)).toEqual({ waitingIndex: 1, end: 2 });
    expect(contentSequence(items, 2)).toEqual({ waitingIndex: 3, end: 4 });
    expect(contentSequence(items, 4)).toEqual({ waitingIndex: -1, end: 5 });
  });

  it('текст и картинка появляются вместе, текст перед видео сначала дочитывают', () => {
    expect(contentSequence([text('Как умер?'), media('image', true)], 0)).toEqual({ waitingIndex: -1, end: 2 });
    expect(contentSequence([media('image', true), text('Кто это?')], 0)).toEqual({ waitingIndex: -1, end: 2 });
    expect(contentSequence([media('image', true), media('audio', true)], 0)).toEqual({ waitingIndex: 1, end: 2 });
    const items = [text('Первый'), text('Второй'), media('video', true)];
    const first = contentSequence(items, 0);
    expect(first).toEqual({ waitingIndex: 1, end: 2 });
    expect(groupReadingMs(items, { start: 0, ...first })).toBe(1000);
    expect(groupReadingMs(items, { start: 2, ...contentSequence(items, 2) })).toBeNull();
  });

  it('отслеживает повтор одного файла по позиции в вопросе', () => {
    const image = media('image', true);
    const items = [image, image, text('Два изображения показаны')];
    expect(contentSequence(items, 0).waitingIndex).toBe(0);
    expect(contentSequence(items, 1).waitingIndex).toBe(-1);
  });

  it('не ждёт контент без waitForFinish и неподдерживаемый HTML', () => {
    const items = [text('Текст из старого пакета', false), media('image', false), media('html', true), media('audio', false)];
    expect(contentSequence(items, 0)).toEqual({ waitingIndex: -1, end: items.length });
  });

  it('последний звук тоже ждёт: за ним только неподдерживаемое', () => {
    const items = [media('audio', true), media('html', true)];
    expect(contentSequence(items, 0)).toEqual({ waitingIndex: 0, end: items.length });
  });

  it('ждёт реплику перед звуком', () => {
    const replic = { ...text('Реплика перед изображением'), placement: 'replic', waitForFinish: true } as const;
    expect(contentSequence([replic, media('audio', false)], 0)).toEqual({ waitingIndex: 0, end: 1 });
  });

  it('заменяет три изображения по очереди, подсказку показывает с последним и сохраняет фоновый звук', () => {
    const image = media('image', true);
    const items = [media('audio', false), image, image, image, text('Подсказка')];

    for (const [start, imageIndex] of [[0, 1], [2, 2]] as const) {
      const { end } = contentSequence(items, start);
      const layout = layoutContent(items.slice(0, end), start);
      expect(layout.visuals.map((visual) => visual.index)).toEqual([imageIndex]);
      expect(layout.backgroundAudios.map((audio) => audio.index)).toEqual([0]);
      expect(layout.texts).toEqual([]);
    }

    const { end } = contentSequence(items, 3);
    const layout = layoutContent(items.slice(0, end), 3);
    expect(layout.visuals.map((visual) => visual.index)).toEqual([3]);
    expect(layout.backgroundAudios.map((audio) => audio.index)).toEqual([0]);
    expect(layout.texts).toEqual(['Подсказка']);
  });
});

it('о конце показа экран сообщает и для вопроса, и для ответа со звуком или видео', () => {
  const clip: ScreenContentItem = { kind: 'audio', src: 'a', url: '/a', placement: 'background', waitForFinish: true };
  const caption: ScreenContentItem = { kind: 'text', text: 'Подпись', placement: 'screen' };
  for (const answer of [false, true]) {
    expect(reportsShown([caption, clip], answer, false)).toBe(true);
    expect(reportsShown([caption, { ...clip, waitForFinish: false }], answer, false)).toBe(false);
  }
  expect(reportsShown([caption, clip], false, true)).toBe(false);
});

describe('optionsShown', () => {
  it('ждёт последний элемент контента, затем показывает варианты по одному', () => {
    expect(optionsShown(false, false)).toBe('hidden');
    expect(optionsShown(true, false)).toBe('stagger');
  });

  it('кнопки открыты раньше — варианты видны сразу', () => {
    expect(optionsShown(false, true)).toBe('now');
    expect(optionsShown(true, true)).toBe('now');
  });
});

describe('readingTimeMs', () => {
  it('использует время из пакета или рассчитывает паузу по длине всех текстов', () => {
    expect(readingTimeMs([{ ...text('Текст'), durationSec: 2 }])).toBe(2000);
    expect(readingTimeMs([text('Короткий текст'), media('image', true)])).toBe(1000);
    expect(readingTimeMs([text('Текст '.repeat(20)), text('Текст '.repeat(10))])).toBe(9000);
  });
});
