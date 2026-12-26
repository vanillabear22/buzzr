import { z } from 'zod';

/** Коды предупреждений импорта. Предупреждение не прерывает импорт. */
export const IMPORT_WARNING_CODES = [
  /** params: type. */
  'unknown_question_type',
  /** Legacy: только в старых отчётах в data/, новые его не пишут. params: type. */
  'unsupported_question_type',
  /** params: type, round. */
  'unknown_round_type',
  /** params: name, reason (invalid_value | invalid_format | unsupported | unknown), value? (при invalid_value). */
  'unsupported_param',
  /** params: file, folder. */
  'missing_media',
  /** Вложение найдено, но редактор не поддерживает его формат. params: file, folder. */
  'unsupported_media',
  /** params: value? (адрес), target? ('logo' для логотипа). */
  'external_media',
  /** params: type. */
  'unknown_content_type',
  /** params: price (как в пакете). */
  'invalid_price',
  /** params: reason ('negative_price' | 'no_content'). */
  'empty_question_removed',
  /** location: round, theme. */
  'empty_theme_removed',
  /** location: round. */
  'empty_round_removed',
  /** params: file. */
  'unsafe_media_path',
  /** location: round (финальный). Раунды после финала не сыграются. */
  'final_not_last',
  /** Свой `<script>` вопроса не выполняется. */
  'custom_script',
] as const;
export const ImportWarningCode = z.enum(IMPORT_WARNING_CODES);
export type ImportWarningCode = z.infer<typeof ImportWarningCode>;

/** Коды фатальных ошибок импорта. */
export const SIQ_IMPORT_ERROR_CODES = [
  'not_zip',
  'too_large',
  'no_content_xml',
  'invalid_xml',
  'no_package_root',
  'unsupported_version',
  'invalid_package',
  'empty_package',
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

/** Значения, подставляемые в текст предупреждения; состав зависит от кода (см. IMPORT_WARNING_CODES). */
export const WarningParams = z.record(z.string(), z.union([z.string(), z.number()]));
export type WarningParams = z.infer<typeof WarningParams>;

/** Текст предупреждения подбирает клиент по коду и параметрам. */
export const ImportWarning = z.object({
  code: ImportWarningCode,
  params: WarningParams.optional(),
  location: WarningLocation.optional(),
  /** Legacy: готовый текст из старых отчётов в data/. Только для чтения, новые отчёты его не пишут. */
  message: z.string().optional(),
});
export type ImportWarning = z.infer<typeof ImportWarning>;

export const ImportReport = z.object({
  /** Версия SIQ или `draft` — снимок из «Моих пакетов». */
  sourceVersion: z.union([z.literal(4), z.literal(5), z.literal('draft')]),
  stats: z.object({
    rounds: z.number(),
    themes: z.number(),
    questions: z.number(),
    media: z.number(),
  }),
  warnings: z.array(ImportWarning),
});
export type ImportReport = z.infer<typeof ImportReport>;
