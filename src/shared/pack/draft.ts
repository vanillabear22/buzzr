import { z } from 'zod';
import { AnswerOptions, Pack, PriceRange, QuestionFields, Round, Theme } from './schema.ts';

// Идентификаторы узлов сохраняются при перестановке, но не попадают в игровой Pack.
const nodeId = z.string().min(1).max(128);
const draftNumber = z.number().nullable();
const draftQuestion = QuestionFields.extend({
  id: nodeId,
  price: draftNumber,
  priceRange: z.object({ min: draftNumber, max: draftNumber, step: draftNumber }).optional(),
  options: z.array(AnswerOptions.element).optional(),
});
const draftTheme = Theme.extend({ id: nodeId, questions: z.array(draftQuestion) });
const draftRound = Round.extend({ id: nodeId, themes: z.array(draftTheme) });

/** Формат записи редактора допускает пустые поля и незавершённую структуру. */
export const PackDraft = Pack.extend({
  draftVersion: z.literal(1),
  rounds: z.array(draftRound),
});
export type PackDraft = z.infer<typeof PackDraft>;

export function createEmptyDraft(): PackDraft {
  return { draftVersion: 1, formatVersion: 1, name: '', authors: [], sources: [], tags: [], rounds: [] };
}

export const DraftIssue = z.object({
  code: z.enum([
    'required', 'standard_required', 'final_position', 'final_count', 'final_type',
    'invalid_price', 'invalid_range', 'missing_media', 'unsupported_media', 'duplicate_id', 'invalid_options',
  ]),
  nodeId: nodeId.nullable(),
  path: z.array(z.union([z.string(), z.int().nonnegative()])),
});
type Issue = z.infer<typeof DraftIssue>;

/** media содержит только проверенные файлы текущего черновика. */
export function preparePack(draft: PackDraft, media: ReadonlySet<string>):
  | { ok: true; pack: Pack }
  | { ok: false; issues: Issue[] } {
  const issues: Issue[] = [];
  const ids = new Set<string>();
  function at(id: string | null, path: Issue['path']) {
    function report(code: Issue['code'], ...fields: Issue['path']) {
      issues.push({ code, nodeId: id, path: [...path, ...fields] });
    }
    if (id !== null) {
      if (ids.has(id)) report('duplicate_id', 'id');
      ids.add(id);
    }
    return report;
  }

  const root = at(null, []);
  if (!draft.name.trim()) root('required', 'name');
  if (!draft.rounds.some((r) => r.kind === 'standard')) root('standard_required', 'rounds');
  if (draft.logo && (!draft.logo.startsWith('Images/') || !media.has(draft.logo))) root('missing_media', 'logo');

  // Удаляем скрытые параметры только у выпускаемой копии. Исходный документ остаётся редактируемым.
  const copy = PackDraft.parse(draft);
  const clean = (values: string[]) => values.map((value) => value.trim()).filter(Boolean);
  // `@` в начале SIQ читает как ссылку на автора или источник, поэтому экспорт не сошёлся бы с пакетом
  const cleanRefs = (values: string[]) => clean(values.map((value) => value.replace(/^[@\s]+/, '')));
  function cleanInfo(node: { name?: string; comment?: string; authors?: string[]; sources?: string[] }) {
    if (node.name !== undefined) node.name = node.name.trim();
    if (node.comment !== undefined) node.comment = node.comment.trim() || undefined;
    if (node.authors) node.authors = cleanRefs(node.authors);
    if (node.sources) node.sources = cleanRefs(node.sources);
  }
  copy.tags = clean(copy.tags);
  cleanInfo(copy);
  copy.rounds.forEach((round, ri) => {
    cleanInfo(round);
    const final = round.kind === 'final';
    const roundPath = ['rounds', ri];
    const reportRound = at(round.id, roundPath);
    if (final && ri !== copy.rounds.length - 1) reportRound('final_position', 'kind');
    if (!round.name.trim()) reportRound('required', 'name');
    if (!round.themes.length) reportRound('required', 'themes');
    round.themes.forEach((theme, ti) => {
      cleanInfo(theme);
      const themePath = [...roundPath, 'themes', ti];
      const reportTheme = at(theme.id, themePath);
      if (!theme.name.trim()) reportTheme('required', 'name');
      if (final && theme.questions.length !== 1) reportTheme('final_count', 'questions');
      if (!final && !theme.questions.length) reportTheme('required', 'questions');
      theme.questions.forEach((q, qi) => {
        cleanInfo(q);
        q.answers = clean(q.answers);
        q.wrongAnswers = clean(q.wrongAnswers);
        if (!q.authors.length) q.authors = copy.authors;
        if (!q.sources.length) q.sources = copy.sources;
        q.theme = q.theme?.trim() || undefined;
        for (const field of ['content', 'answerContent'] as const) {
          q[field] = q[field].filter((b) => b.kind !== 'text' || b.text.trim());
          for (const block of q[field]) if (block.kind === 'text') block.text = block.text.trim();
        }
        const report = at(q.id, [...themePath, 'questions', qi]);
        if (final && q.type !== 'simple') report('final_type', 'type');
        if (final && q.price === null) q.price = 0;
        if (!QuestionFields.shape.price.safeParse(q.price).success) report('invalid_price', 'price');
        if (q.type === 'secret' || q.type === 'secretPublicPrice' || q.type === 'secretNoQuestion') {
          if (q.priceRange && !PriceRange.safeParse(q.priceRange).success) report('invalid_range', 'priceRange');
        } else {
          delete q.priceRange;
          delete q.theme;
          delete q.selectionMode;
        }
        // у «кота без вопроса» вопрос не задаётся, выбирать не из чего: ответом остаётся текст варианта, а не его метка
        if (q.type === 'secretNoQuestion' && q.options?.length) {
          q.answers = clean(q.options.flatMap(({ label, item }) => label === q.answers[0] && item.kind === 'text' ? [item.text] : []));
          delete q.options;
        }
        if (!q.options?.length) delete q.options;
        for (const { item } of q.options ?? []) if (item.kind === 'text') item.text = item.text.trim();
        if (q.options) {
          q.answers = q.answers.slice(0, 1);
          const valid = AnswerOptions.safeParse(q.options).success && q.options.some(({ label }) => label === q.answers[0])
            && q.options.every(({ item }) => item.kind !== 'text' || item.text);
          if (!valid) report('invalid_options', 'options');
        }
        if (q.type !== 'secretNoQuestion') {
          if (!q.content.some((item) => item.kind !== 'text' || item.text.trim())) report('required', 'content');
          if (!q.options && !q.answers.some((answer) => answer.trim())) report('required', 'answers');
        }
        for (const [field, items] of [
          ['content', q.content], ['answerContent', q.answerContent], ['options', (q.options ?? []).map(({ item }) => item)],
        ] as const) {
          items.forEach((item, index) => {
            if (item.kind === 'text') return;
            const folders = { image: 'Images/', audio: 'Audio/', video: 'Video/' };
            if (item.kind === 'html' || !item.src.startsWith(folders[item.kind])) {
              report('unsupported_media', field, index);
            } else if (!media.has(item.src)) report('missing_media', field, index);
          });
        }
      });
    });
  });
  return issues.length ? { ok: false, issues } : { ok: true, pack: Pack.parse(copy) };
}
