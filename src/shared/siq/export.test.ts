import { expect, it } from 'vitest';
import { Pack, QuestionType } from '../pack/index.ts';
import { exportSiq, serializeV5, SiqExportError } from './export.ts';
import { importSiq } from './import.ts';

function sample() {
  const questions = QuestionType.options.map((type, i) => ({
    price: 100 * (i + 1), type, authors: [], sources: [],
    ...(type.startsWith('secret') ? {
      theme: 'Кот', priceRange: { min: 100, max: 500, step: 0 }, selectionMode: 'exceptCurrent',
    } : {}),
    content: type === 'secretNoQuestion' ? [] : [
      { kind: 'text', text: 'А < Б & "В" > Г', placement: 'screen' },
      { kind: 'audio', src: 'Audio/a.mp3', placement: 'background', durationSec: 75, waitForFinish: false },
    ],
    answerContent: [{ kind: 'video', src: 'Video/a.mp4', placement: 'screen', waitForFinish: true }],
    answers: type === 'secretNoQuestion' ? [] : ['Да', 'Верно'], wrongAnswers: ['Нет'], comment: 'Ответ',
  }));
  return Pack.parse({
    name: 'Проверка & "тест"', logo: 'Images/a.png', formatVersion: 1, tags: ['Друзья'],
    sources: ['Книга'], authors: ['Пётр'], comment: 'Описание',
    rounds: [
      { name: 'Р', kind: 'standard', themes: [{ name: 'Вопросы', questions }] },
      { name: 'Ф', kind: 'final', themes: [{ name: 'Т', questions: [questions[0]] }] },
    ],
  });
}
const media = ['Audio/a.mp3', 'Video/a.mp4', 'Images/a.png', 'Images/extra.png']
  .map((path, i) => ({ path, data: Uint8Array.of(i) }));

it('сохраняет типы, параметры, наследование, текст, обложку и только используемые файлы', () => {
  const { pack, media: files } = importSiq(exportSiq(sample(), media));
  expect(pack.name).toBe('Проверка & "тест"');
  expect(pack.rounds[0]?.themes[0]?.questions.map((q) => q.type)).toEqual(QuestionType.options);
  expect(pack.rounds[0]?.themes[0]?.questions[0]?.authors).toEqual(['Пётр']);
  expect(files).toHaveLength(3);
  expect(files).toEqual(expect.arrayContaining(media.slice(0, 3)));
});

it('не выпускает неполные, повреждённые или слишком большие архивы', () => {
  expect(() => exportSiq(sample(), [])).toThrow(SiqExportError);
  expect(() => exportSiq(sample(), media, 1)).toThrow('too_large');
  expect(() => exportSiq(sample(), media, 100000, 1)).toThrow('too_large');
  expect(() => serializeV5({ ...sample(), name: '\0' })).toThrow(SiqExportError);
  expect(() => exportSiq({ ...sample(), tags: [''] }, media)).toThrow(SiqExportError);
});

it.each(['simple', 'forAll', 'stakeAll'] as const)('%s: варианты ответа переживают экспорт и импорт без предупреждений', (type) => {
  const pack = sample();
  const index = QuestionType.options.indexOf(type);
  const question = pack.rounds[0]!.themes[0]!.questions[index]!;
  question.answers = ['B'];
  question.options = [
    { label: 'A', item: { kind: 'text', text: 'Фейк & "правда"', placement: 'screen' } },
    { label: 'B', item: { kind: 'image', src: 'Images/extra.png', placement: 'screen', waitForFinish: true } },
  ];
  const result = importSiq(exportSiq(pack, media));
  expect(result.report.warnings).toEqual([]);
  expect(result.pack.rounds[0]?.themes[0]?.questions[index]).toMatchObject({ type, answers: ['B'], options: question.options });
  expect(result.media.map(({ path }) => path)).toContain('Images/extra.png');
});
