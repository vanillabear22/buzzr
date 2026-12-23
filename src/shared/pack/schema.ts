import { z } from 'zod';

/** Запрещённые в имени файла символы: управляющие и зарезервированные в Windows. */
// eslint-disable-next-line no-control-regex
const FORBIDDEN_FILE_NAME_CHARS = /[\u0000-\u001f<>:"|?*]/;

const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/**
 * Безопасно ли имя файла для хранения на диске (в т. ч. в Windows): непустое, без `/`, `\`,
 * запрещённых символов, не `.`/`..`, без точки или пробела в конце, не имя устройства (CON, NUL, COM1…).
 * Защита от zip-slip и путей вне папки медиа в пакете; на диск сервер пишет под своими случайными именами.
 */
export function isSafeMediaFileName(name: string): boolean {
  return (
    name.length > 0 &&
    name !== '.' &&
    name !== '..' &&
    !name.includes('/') &&
    !name.includes('\\') &&
    !FORBIDDEN_FILE_NAME_CHARS.test(name) &&
    !/[. ]$/.test(name) &&
    !WINDOWS_RESERVED_NAME.test(name)
  );
}

const MEDIA_FOLDERS = ['Images', 'Audio', 'Video', 'Html'] as const;
export type MediaFolder = (typeof MEDIA_FOLDERS)[number];

/** Путь медиафайла внутри пакета: `Images/<имя>`. Имя декодировано, в NFC, без разделителей. */
export const MediaPath = z.string().refine((value) => {
  const slash = value.indexOf('/');
  if (slash < 0) return false;
  const folder = value.slice(0, slash);
  const name = value.slice(slash + 1);
  return (MEDIA_FOLDERS as readonly string[]).includes(folder) && isSafeMediaFileName(name);
}, 'Некорректный путь медиафайла');
export type MediaPath = z.infer<typeof MediaPath>;

export const QuestionType = z.enum([
  'simple',
  'stake',
  'noRisk',
  'secret',
  'secretPublicPrice',
  'secretNoQuestion',
]);
export type QuestionType = z.infer<typeof QuestionType>;

const TextItem = z.object({
  kind: z.literal('text'),
  text: z.string(),
  placement: z.enum(['screen', 'replic']),
  durationSec: z.number().nonnegative().optional(),
  waitForFinish: z.boolean().optional(),
});

const MediaItem = z.object({
  kind: z.enum(['image', 'audio', 'video', 'html']),
  src: MediaPath,
  placement: z.enum(['screen', 'background']),
  durationSec: z.number().nonnegative().optional(),
  waitForFinish: z.boolean(),
});

/** Элемент контента вопроса или ответа. Для медиа `src` — путь внутри пакета (внешних URL нет). */
export const ContentItem = z.discriminatedUnion('kind', [TextItem, MediaItem]);
export type ContentItem = z.infer<typeof ContentItem>;

export const PriceRange = z
  .object({
    min: z.int().nonnegative(),
    max: z.int().nonnegative(),
    step: z.int().nonnegative(),
  })
  .refine((range) => range.min <= range.max, 'min не может быть больше max');
export type PriceRange = z.infer<typeof PriceRange>;

export const Question = z.object({
  price: z.int().nonnegative(),
  type: QuestionType,
  /** Показывается как вопрос. */
  content: z.array(ContentItem),
  /** Показывается после ответа. */
  answerContent: z.array(ContentItem),
  /** Правильные ответы; бывает `[""]`. */
  answers: z.array(z.string()),
  wrongAnswers: z.array(z.string()),
  comment: z.string().optional(),
  authors: z.array(z.string()),
  sources: z.array(z.string()),
  /** Собственная тема спецвопроса (секрет и т. п.). */
  theme: z.string().optional(),
  priceRange: PriceRange.optional(),
  selectionMode: z.enum(['any', 'exceptCurrent']).optional(),
});
export type Question = z.infer<typeof Question>;

export const Theme = z.object({
  name: z.string(),
  comment: z.string().optional(),
  questions: z.array(Question),
});
export type Theme = z.infer<typeof Theme>;

export const Round = z.object({
  name: z.string(),
  kind: z.enum(['standard', 'final']),
  themes: z.array(Theme),
  comment: z.string().optional(),
});
export type Round = z.infer<typeof Round>;

export const Pack = z.object({
  formatVersion: z.literal(1),
  name: z.string(),
  authors: z.array(z.string()),
  /** Источники пакета; в пакетах, сохранённых до их появления, нет поля. */
  sources: z.array(z.string()).default([]),
  date: z.string().optional(),
  difficulty: z.int().nonnegative().optional(),
  language: z.string().optional(),
  publisher: z.string().optional(),
  restriction: z.string().optional(),
  tags: z.array(z.string()),
  logo: MediaPath.optional(),
  comment: z.string().optional(),
  rounds: z.array(Round).min(1),
});
export type Pack = z.infer<typeof Pack>;

/** Пути медиа, на которые ссылается пакет: логотип, содержимое и показ ответа. */
export function packMediaPaths(pack: Pack): Set<string> {
  const paths = new Set<string>();
  if (pack.logo) paths.add(pack.logo);
  for (const r of pack.rounds) for (const t of r.themes) for (const q of t.questions) {
    for (const block of [...q.content, ...q.answerContent]) if (block.kind !== 'text') paths.add(block.src);
  }
  return paths;
}
