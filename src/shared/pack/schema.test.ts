import { describe, expect, it } from 'vitest';
import { ContentItem, MediaPath, Pack, PriceRange, isSafeMediaFileName, packMediaPaths } from './schema.ts';

const question = {
  price: 100,
  type: 'simple',
  content: [{ kind: 'text', text: 'Вопрос', placement: 'screen' }],
  answerContent: [],
  answers: [''],
  wrongAnswers: [],
  authors: [],
  sources: [],
};

const pack = {
  formatVersion: 1,
  name: 'Пакет',
  authors: [],
  tags: [],
  rounds: [{ name: 'Р1', kind: 'standard', themes: [{ name: 'Т', questions: [question] }] }],
};

describe('MediaPath', () => {
  it.each(['Images/a.jpg', 'Audio/Снимок 6.mp3', 'Video/x', 'Html/a..b.html'])('принимает %s', (p) => {
    expect(MediaPath.safeParse(p).success).toBe(true);
  });

  it.each([
    'a.jpg',
    'Texts/a.xml',
    'Images/',
    'Images/../a.jpg',
    'Images/..',
    'Images/a/b.jpg',
    'Images\\a.jpg',
    'Images/a\\b.jpg',
    'Images/a:b.jpg',
    '/Images/a.jpg',
    'images/a.jpg',
  ])('отклоняет %s', (p) => {
    expect(MediaPath.safeParse(p).success).toBe(false);
  });

  it('isSafeMediaFileName отклоняет . и управляющие символы', () => {
    expect(isSafeMediaFileName('.')).toBe(false);
    expect(isSafeMediaFileName('a\u0000b')).toBe(false);
    expect(isSafeMediaFileName('файл.png')).toBe(true);
  });

  it.each(['a.', 'a ', 'CON', 'con.txt', 'Nul', 'aux.tar.gz', 'COM1', 'lpt9.png', 'PRN.'])(
    'isSafeMediaFileName отклоняет Windows-небезопасное %j',
    (name) => {
      expect(isSafeMediaFileName(name)).toBe(false);
    },
  );

  it.each(['console.png', 'com10.png', 'com0', 'lpt.txt', 'a.b'])('isSafeMediaFileName принимает %j', (name) => {
    expect(isSafeMediaFileName(name)).toBe(true);
  });
});

describe('ContentItem', () => {
  it('разбирает текст и медиа', () => {
    expect(ContentItem.safeParse({ kind: 'text', text: 'x', placement: 'replic' }).success).toBe(true);
    expect(
      ContentItem.safeParse({
        kind: 'audio',
        src: 'Audio/a.mp3',
        placement: 'background',
        durationSec: 10,
        waitForFinish: false,
      }).success,
    ).toBe(true);
  });

  it('отклоняет внешний URL и неверное placement', () => {
    expect(
      ContentItem.safeParse({ kind: 'image', src: 'http://x/a.jpg', placement: 'screen', waitForFinish: true })
        .success,
    ).toBe(false);
    expect(ContentItem.safeParse({ kind: 'text', text: 'x', placement: 'background' }).success).toBe(false);
  });
});

describe('PriceRange', () => {
  it('min <= max', () => {
    expect(PriceRange.safeParse({ min: 100, max: 500, step: 100 }).success).toBe(true);
    expect(PriceRange.safeParse({ min: 500, max: 100, step: 100 }).success).toBe(false);
    expect(PriceRange.safeParse({ min: 1, max: 5, step: -1 }).success).toBe(false);
  });
});

describe('Pack', () => {
  it('принимает корректный пакет', () => {
    expect(Pack.safeParse(pack).success).toBe(true);
  });

  it('требует хотя бы один раунд', () => {
    expect(Pack.safeParse({ ...pack, rounds: [] }).success).toBe(false);
  });

  it('требует formatVersion 1', () => {
    expect(Pack.safeParse({ ...pack, formatVersion: 2 }).success).toBe(false);
  });

  it('отклоняет дробную и отрицательную цену', () => {
    for (const price of [1.5, -1]) {
      const bad = { ...pack, rounds: [{ ...pack.rounds[0], themes: [{ name: 'Т', questions: [{ ...question, price }] }] }] };
      expect(Pack.safeParse(bad).success).toBe(false);
    }
  });

  it('отклоняет неизвестный тип вопроса', () => {
    const bad = { ...pack, rounds: [{ ...pack.rounds[0], themes: [{ name: 'Т', questions: [{ ...question, type: 'auction' }] }] }] };
    expect(Pack.safeParse(bad).success).toBe(false);
  });
});

describe('packMediaPaths', () => {
  it('собирает логотип, содержимое и показ ответа без повторов', () => {
    const image = { kind: 'image', src: 'Images/a.jpg', placement: 'screen', waitForFinish: true } as const;
    const media = Pack.parse({ ...pack, logo: 'Images/logo.png', rounds: [{ ...pack.rounds[0], themes: [{ name: 'Т', questions: [
      { ...question, content: [image] },
      { ...question, answerContent: [image, { kind: 'video', src: 'Video/v.mp4', placement: 'screen', waitForFinish: true }] },
    ] }] }] });
    expect([...packMediaPaths(media)].sort()).toEqual(['Images/a.jpg', 'Images/logo.png', 'Video/v.mp4']);
  });
});
