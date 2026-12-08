import { z } from 'zod';

/** Коды предупреждений импорта. Предупреждение не прерывает импорт. */
export const IMPORT_WARNING_CODES = [
  'unknown_question_type',
  'unknown_round_type',
  /** Параметр или возможность формата, которые v1 не поддерживает (в т. ч. stakeAll → simple). */
  'unsupported_param',
  'missing_media',
  'external_media',
  'unknown_content_type',
  'invalid_price',
  'empty_question_removed',
  'empty_theme_removed',
  'empty_round_removed',
  'unsafe_media_path',
] as const;
export const ImportWarningCode = z.enum(IMPORT_WARNING_CODES);
export type ImportWarningCode = z.infer<typeof ImportWarningCode>;

/** Коды фатальных ошибок импорта. */
export const SIQ_IMPORT_ERROR_CODES = [
  'not_zip',
  'too_large',
  'no_content_xml',
  'invalid_xml',
  'unsupported_version',
  'invalid_package',
] as const;
export const SiqImportErrorCode = z.enum(SIQ_IMPORT_ERROR_CODES);
export type SiqImportErrorCode = z.infer<typeof SiqImportErrorCode>;

/** Где в пакете возникло предупреждение. `question` — цена вопроса. */
export const WarningLocation = z.object({
  round: z.string().optional(),
  theme: z.string().optional(),
  question: z.number().optional(),
});
export type WarningLocation = z.infer<typeof WarningLocation>;

export const ImportWarning = z.object({
  code: ImportWarningCode,
  /** Сообщение для пользователя, по-русски. */
  message: z.string(),
  location: WarningLocation.optional(),
});
export type ImportWarning = z.infer<typeof ImportWarning>;

export const ImportReport = z.object({
  sourceVersion: z.union([z.literal(4), z.literal(5)]),
  stats: z.object({
    rounds: z.number(),
    themes: z.number(),
    questions: z.number(),
    media: z.number(),
  }),
  warnings: z.array(ImportWarning),
});
export type ImportReport = z.infer<typeof ImportReport>;
