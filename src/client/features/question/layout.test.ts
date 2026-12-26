import { describe, expect, it } from 'vitest';
import type { ScreenContentItem } from '../../../shared/game/index.ts';
import { layoutContent } from './layout.ts';

const media = (kind: 'image' | 'audio' | 'video' | 'html', placement: 'screen' | 'background' = 'screen'): ScreenContentItem => ({
  kind,
  src: `f.${kind}`,
  url: `/media/p/f.${kind}`,
  placement,
  waitForFinish: false,
});

describe('layoutContent', () => {
  it('раскладывает по ролям с сохранением порядка', () => {
    const layout = layoutContent([
      { kind: 'text', text: 'Первый', placement: 'screen' },
      media('image'),
      { kind: 'text', text: 'Реплика', placement: 'replic' },
      media('audio'),
      media('audio', 'background'),
      media('video'),
      { kind: 'text', text: 'Второй', placement: 'screen' },
      media('html'),
    ]);
    expect(layout.texts).toEqual(['Первый', 'Второй']);
    expect(layout.replics).toEqual(['Реплика']);
    expect(layout.visuals.map((v) => v.kind)).toEqual(['image', 'video']);
    expect(layout.audios).toHaveLength(1);
    expect(layout.backgroundAudios).toHaveLength(1);
    expect(layout.visuals.map((v) => v.index)).toEqual([1, 5]);
    expect(layout.audios[0]?.index).toBe(3);
    expect(layout.backgroundAudios[0]?.index).toBe(4);
  });

  it('не повторяет текст ответа, но оставляет пояснение и индексы медиа', () => {
    const layout = layoutContent([
      { kind: 'text', text: ' жизнь Пи ', placement: 'screen' },
      { kind: 'text', text: '«Жизнь Пи» (2012)', placement: 'screen' },
      media('image'),
    ], 0, ['Жизнь Пи', 'Life of Pi']);
    expect(layout.texts).toEqual(['«Жизнь Пи» (2012)']);
    expect(layout.visuals[0]?.index).toBe(2);
  });

  it('оставляет текст и картинку, пока следом играет только звук', () => {
    const text = (value: string): ScreenContentItem => ({ kind: 'text', text: value, placement: 'screen', waitForFinish: true });
    const audio = { ...media('audio', 'background'), waitForFinish: true };
    const items = [text('Старый'), media('image'), text('Вопрос'), audio, audio];
    for (const start of [3, 4]) {
      const layout = layoutContent(items, start);
      expect(layout.texts).toEqual(['Вопрос']);
      expect(layout.visuals.map((v) => v.index)).toEqual([1]);
    }
    expect(layoutContent([...items, text('Новый')], 5).texts).toEqual(['Новый']);
    expect(layoutContent([{ ...media('video'), waitForFinish: true }, audio], 1).visuals).toEqual([]);
  });

  it('при смене группы сохраняет неблокирующее аудио и его исходный индекс', () => {
    const layout = layoutContent([
      media('audio', 'background'),
      { ...media('audio'), waitForFinish: true },
      media('video'),
    ], 2);
    expect(layout.backgroundAudios[0]?.index).toBe(0);
    expect(layout.audios).toHaveLength(0);
    expect(layout.visuals[0]?.index).toBe(2);
  });
});
