import { z } from 'zod';
import { ImportReport, SIQ_IMPORT_ERROR_CODES } from '../siq/report.ts';

/** Идентификатор пакета в библиотеке; безопасен для пути и URL. */
export const PackId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export const PackSummary = z.object({
  id: PackId,
  name: z.string(),
  rounds: z.number().int().nonnegative(),
  questions: z.number().int().nonnegative(),
  mediaCount: z.number().int().nonnegative(),
  sizeBytes: z.number().int().nonnegative(),
  /** ISO-8601. */
  importedAt: z.iso.datetime(),
  fromEditor: z.literal(true).optional(),
  sourceVersion: z.union([z.literal(4), z.literal(5)]),
  /** Число предупреждений импорта. */
  warnings: z.number().int().nonnegative(),
});
export type PackSummary = z.infer<typeof PackSummary>;

export const HistoryId = z.string().regex(/^[a-f0-9]{64}$/);
export const PackHistoryEntry = PackSummary.pick({ name: true, rounds: true, questions: true }).extend({
  id: HistoryId,
  lastPlayedAt: z.iso.datetime(),
});
export type PackHistoryEntry = z.infer<typeof PackHistoryEntry>;

/** Сведения о текущем пакете в пульте ведущего. */
export const PackInfo = z.object({
  summary: PackSummary,
  report: ImportReport,
  authors: z.array(z.string()),
  sources: z.array(z.string()),
  tags: z.array(z.string()),
  comment: z.string().optional(),
  date: z.string().optional(),
  language: z.string().optional(),
  publisher: z.string().optional(),
  difficulty: z.int().nonnegative().optional(),
  restriction: z.string().optional(),
  logoUrl: z.string().optional(),
  rounds: z.array(z.object({
    name: z.string(),
    kind: z.enum(['standard', 'final']),
    comment: z.string().optional(),
    themes: z.array(z.object({
      name: z.string(),
      comment: z.string().optional(),
      questions: z.int().nonnegative(),
    })),
  })),
});
export type PackInfo = z.infer<typeof PackInfo>;

/** Заголовок с `hostToken` любой комнаты: без него `POST /api/packs` отвечает 403 `forbidden`. */
export const HOST_TOKEN_HEADER = 'x-host-token';

/** Лимит размера загружаемого .siq (multipart `fileSize`). */
export const MAX_UPLOAD_BYTES = 512 * 1024 * 1024;

/** `POST /api/packs`, multipart, поле `file` (.siq), заголовок `HOST_TOKEN_HEADER` → 200. */
export const UploadPackResponse = z.object({ pack: PackSummary, report: ImportReport });
export type UploadPackResponse = z.infer<typeof UploadPackResponse>;

const HTTP_ERROR_CODES = [
  /** Превышен размер загрузки (лимит multipart) или распакованного пакета. */
  'too_large',
  /** Нет поля `file` или это не файл. */
  'invalid_file',
  ...SIQ_IMPORT_ERROR_CODES,
  /** Нет или неверный заголовок `HOST_TOKEN_HEADER`. */
  'forbidden',
  'pack_conflict',
  'not_found',
  'internal',
] as const;
export const HttpErrorCode = z.enum(HTTP_ERROR_CODES);
export type HttpErrorCode = z.infer<typeof HttpErrorCode>;

/** Тело ответа при любой ошибке HTTP API. */
export const HttpErrorBody = z.object({
  error: z.object({ code: HttpErrorCode }),
});
export type HttpErrorBody = z.infer<typeof HttpErrorBody>;

/**
 * `GET /media/:packId/*` — раздача файла пакета; `*` — случайное имя файла на диске из `media.json`
 * (128 бит в hex и безопасное расширение, packs У3). Исходный путь из пакета (`Images/pic.jpg`) не подходит.
 */
export const MediaParams = z.object({
  packId: PackId,
  '*': z.string().regex(/^[a-f0-9]{32}(\.[a-z0-9]{1,5})?$/),
});
export type MediaParams = z.infer<typeof MediaParams>;
