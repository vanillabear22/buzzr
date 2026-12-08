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
  sourceVersion: z.union([z.literal(4), z.literal(5)]),
  /** Число предупреждений импорта. */
  warnings: z.number().int().nonnegative(),
});
export type PackSummary = z.infer<typeof PackSummary>;

/** Заголовок с `hostToken` любой комнаты: без него `POST /api/packs` отвечает 403 `forbidden`. */
export const HOST_TOKEN_HEADER = 'x-host-token';

/** Лимит размера загружаемого .siq (multipart `fileSize`). */
export const MAX_UPLOAD_BYTES = 512 * 1024 * 1024;

/** `POST /api/packs`, multipart, поле `file` (.siq), заголовок `HOST_TOKEN_HEADER` → 200. */
export const UploadPackResponse = z.object({ pack: PackSummary, report: ImportReport });
export type UploadPackResponse = z.infer<typeof UploadPackResponse>;

export const HTTP_ERROR_CODES = [
  /** Превышен размер загрузки (лимит multipart) или распакованного пакета. */
  'too_large',
  /** Нет поля `file` или это не файл. */
  'invalid_file',
  ...SIQ_IMPORT_ERROR_CODES,
  /** Нет или неверный заголовок `HOST_TOKEN_HEADER`. */
  'forbidden',
  'not_found',
  'internal',
] as const;
export const HttpErrorCode = z.enum(HTTP_ERROR_CODES);
export type HttpErrorCode = z.infer<typeof HttpErrorCode>;

/** Тело ответа при любой ошибке HTTP API. */
export const HttpErrorBody = z.object({
  error: z.object({ code: HttpErrorCode, message: z.string() }),
});
export type HttpErrorBody = z.infer<typeof HttpErrorBody>;

/**
 * `GET /media/:packId/*` — раздача файла пакета; `*` — путь внутри пакета (`Images/pic.jpg`),
 * как в `src` Pack. Сервер дополнительно проверяет путь (MediaPath), прежде чем идти на диск.
 */
export const MediaParams = z.object({
  packId: PackId,
  '*': z.string().min(1).max(512),
});
export type MediaParams = z.infer<typeof MediaParams>;
