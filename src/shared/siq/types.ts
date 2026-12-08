import type { Pack } from '../pack/index.ts';
import type { ImportReport, ImportWarningCode, SiqImportErrorCode, WarningLocation, WarningParams } from './report.ts';

export { IMPORT_WARNING_CODES, SIQ_IMPORT_ERROR_CODES } from './report.ts';
export type { ImportReport, ImportWarning, ImportWarningCode, SiqImportErrorCode, WarningLocation, WarningParams } from './report.ts';

/** Тип медиа в ссылке; определяет папку: Images / Audio / Video / Html. */
export type MediaKind = 'image' | 'audio' | 'video' | 'html';

export interface MediaFile {
  /** Совпадает с `src` в Pack, например `Images/pic.jpg`. */
  path: string;
  data: Uint8Array;
}

export interface SiqImportResult {
  pack: Pack;
  /** Только реально использованные в Pack файлы, без дублей. */
  media: MediaFile[];
  report: ImportReport;
}

/** Фатальная ошибка импорта. Текст для пользователя подбирает клиент по коду. */
export class SiqImportError extends Error {
  readonly code: SiqImportErrorCode;

  constructor(code: SiqImportErrorCode) {
    super(code);
    this.name = 'SiqImportError';
    this.code = code;
  }
}

/** Что парсеры v4/v5 получают от инфраструктуры импорта. */
export interface ParseContext {
  /**
   * Ищет файл `fileName` (без `@`) в папке по типу, регистрирует его как использованный
   * и возвращает `src` для Pack (`Images/<имя>`). Нет файла → warning `missing_media` и `null`;
   * небезопасное имя → `unsafe_media_path` и `null`.
   */
  resolveMedia(kind: MediaKind, fileName: string, location?: WarningLocation): string | null;
  /** Добавляет предупреждение в отчёт. */
  warn(code: ImportWarningCode, params?: WarningParams, location?: WarningLocation): void;
}
