import { describe, expect, it } from 'vitest';
import { PackDraft, createEmptyDraft, preparePack } from './draft.ts';
import { Pack, QuestionType } from './schema.ts';

function sample() {
  const question: PackDraft['rounds'][number]['themes'][number]['questions'][number] = {
    id: 'q', type: 'simple' as const, price: 100, answers: ['4'], wrongAnswers: [],
    content: [{ kind: 'text' as const, text: '2 + 2', placement: 'screen' as const }],
    answerContent: [], authors: [], sources: [],
  };
  const theme = { id: 't', name: 'Счёт', questions: [question] };
  const round: PackDraft['rounds'][number] = { id: 'r', name: 'Первый', kind: 'standard', themes: [theme] };
  const draft: PackDraft = { ...createEmptyDraft(), name: 'Игра', rounds: [round] };
  return { draft, round, theme, question };
}

describe('PackDraft', () => {
  it('начинается без раундов и не меняет требования игрового пакета', () => {
    const empty = createEmptyDraft();
    expect(PackDraft.parse(empty).rounds).toEqual([]);
    expect(Pack.safeParse(empty).success).toBe(false);
    empty.tags.push('тест');
    expect(createEmptyDraft().tags).toEqual([]);
  });

  it('сохраняет незаконченный вопрос и частично заполненный диапазон', () => {
    const { draft, question } = sample();
    Object.assign(question, {
      price: null, type: 'secret', content: [], answers: [''], priceRange: { min: 50, max: null, step: null },
    });
    expect(PackDraft.parse(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
  });

  it('отклоняет неизвестную версию', () => {
    expect(PackDraft.safeParse({ ...createEmptyDraft(), draftVersion: 2 }).success).toBe(false);
  });
});

describe('preparePack', () => {
  const files = new Set(['Images/a.png']);
  it.each(QuestionType.options)('выпускает %s без служебных полей', (type) => {
    const { draft, question } = sample();
    question.type = type;
    question.priceRange = { min: 100, max: 200, step: 0 };
    if (type === 'secretNoQuestion') {
      question.content = [];
      question.answers = [];
    }
    const result = preparePack(draft, files);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pack).not.toHaveProperty('draftVersion');
    const q = result.pack.rounds[0]?.themes[0]?.questions[0];
    expect(q).not.toHaveProperty('id');
    expect(q?.type).toBe(type);
    expect(q?.priceRange).toEqual(type.startsWith('secret') ? question.priceRange : undefined);
    expect(question.priceRange.step).toBe(0);
  });

  it('сообщает все ошибки ячейки с путями и идентификатором', () => {
    const { draft, question } = sample();
    question.type = 'secret';
    question.price = -0.5;
    question.priceRange = { min: 200, max: 100, step: 10 };
    question.content = [{ kind: 'text', text: '  ', placement: 'screen' }];
    question.answers = ['  '];
    const result = preparePack(draft, files);
    expect(result).toEqual({
      ok: false,
      issues: ['price', 'priceRange', 'content', 'answers'].map((field, i) => ({
        path: ['rounds', 0, 'themes', 0, 'questions', 0, field], nodeId: 'q',
        code: ['invalid_price', 'invalid_range', 'required', 'required'][i],
      })),
    });
  });

  it('убирает пустые блоки и строки только у готового пакета', () => {
    const { draft, question } = sample();
    question.content.push({ kind: 'text', placement: 'screen', text: ' ' });
    question.answers = [' ', ' 4 ', ''];
    const result = preparePack(draft, files);
    expect(result.ok && result.pack.rounds[0]?.themes[0]?.questions[0]).toMatchObject({
      answers: ['4'], content: [{ text: '2 + 2' }],
    });
    expect(question.content).toHaveLength(2);
  });

  it('принимает медиа без текста и проверяет вложения раскрытия', () => {
    const { draft, question } = sample();
    question.content = [{ kind: 'image', src: 'Images/a.png', placement: 'screen', waitForFinish: true }];
    expect(preparePack(draft, files).ok).toBe(true);
    question.answerContent = [{ kind: 'video', src: 'Video/a.mp4', placement: 'screen', waitForFinish: true }];
    expect(preparePack(draft, files)).toMatchObject({ ok: false, issues: [{ code: 'missing_media' }] });
  });

  it('требует обычный раунд и один простой вопрос в каждой теме последнего финала', () => {
    const { draft, round, question, theme } = sample();
    round.kind = 'final';
    question.price = null;
    expect(preparePack(draft, files)).toMatchObject({ issues: [{ code: 'standard_required' }] });
    const standard = sample().round;
    round.id = 'fr';
    theme.id = 'ft';
    question.id = 'fq';
    draft.rounds.unshift(standard);
    const result = preparePack(draft, files);
    expect(result.ok && result.pack.rounds[1]?.themes[0]?.questions[0]?.price).toBe(0);
    expect(question.price).toBeNull();
    draft.rounds.reverse();
    question.type = 'stake';
    theme.questions.push({ ...question, id: 'extra', type: 'simple' });
    expect(preparePack(draft, files)).toMatchObject({
      issues: [{ code: 'final_position' }, { code: 'final_count' }, { code: 'final_type' }],
    });
  });
});

describe('варианты ответа в черновике', () => {
  const text = (label: string, value: string) => ({ label, item: { kind: 'text' as const, text: value, placement: 'screen' as const } });
  const image = (label: string) => ({ label, item: { kind: 'image' as const, src: 'Images/a.png', placement: 'screen' as const, waitForFinish: true } });

  function check(options: NonNullable<ReturnType<typeof sample>['question']['options']>, answers: string[], files: string[] = []) {
    const { draft, question } = sample();
    Object.assign(question, { options, answers });
    expect(PackDraft.parse(draft)).toEqual(draft);
    const result = preparePack(draft, new Set(files));
    return result.ok ? result.pack.rounds[0]?.themes[0]?.questions[0] : result.issues.map(({ code, path }) => [code, ...path.slice(6)]);
  }

  it('готовые варианты попадают в пакет без пробелов и лишних ответов', () => {
    expect(check([text('A', ' Фейк '), image('B')], ['A', 'лишний'], ['Images/a.png'])).toMatchObject({
      answers: ['A'], options: [text('A', 'Фейк'), image('B')],
    });
  });

  it('незаконченные варианты блокируют игру с одной причиной', () => {
    const invalid = [['invalid_options', 'options']];
    expect(check([text('A', 'Фейк')], ['A'])).toEqual(invalid);
    expect(check([text('A', 'Фейк'), text('B', ' ')], ['A'])).toEqual(invalid);
    expect(check([text('A', 'Фейк'), text('B', 'Правда')], [])).toEqual(invalid);
    expect(check([text('A', 'Фейк'), image('B')], ['A'])).toEqual([['missing_media', 'options', 1]]);
  });

  it('у «кота без вопроса» варианты в пакет не попадают', () => {
    const { draft, question } = sample();
    Object.assign(question, { type: 'secretNoQuestion', options: [text('A', '')] });
    const result = preparePack(draft, new Set());
    expect(result.ok && result.pack.rounds[0]?.themes[0]?.questions[0]).not.toHaveProperty('options');
    // ответом становится текст отмеченного варианта, а не его метка
    Object.assign(question, { answers: ['B'], options: [text('A', 'Фейк'), text('B', ' Правда ')] });
    const marked = preparePack(draft, new Set());
    expect(marked.ok && marked.pack.rounds[0]?.themes[0]?.questions[0]?.answers).toEqual(['Правда']);
  });

  it('`@` в начале автора и источника убирается: SIQ прочёл бы его как ссылку', () => {
    const { draft, question } = sample();
    draft.authors = ['@vasya', ' @ '];
    question.sources = ['@@wiki', 'a@b.c'];
    const result = preparePack(draft, new Set());
    expect(result.ok && result.pack).toMatchObject({ authors: ['vasya'], rounds: [{ themes: [{ questions: [{ sources: ['wiki', 'a@b.c'] }] }] }] });
  });
});
