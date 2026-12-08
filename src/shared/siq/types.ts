import type { Pack } from '../pack/index.ts';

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
export type ImportWarningCode = (typeof IMPORT_WARNING_CODES)[number];

/** Где в пакете возникло предупреждение. `question` — цена вопроса. */
export interface WarningLocation {
  round?: string;
  theme?: string;
  question?: number;
}

export interface ImportWarning {
  code: ImportWarningCode;
  /** Сообщение для пользователя, по-русски. */
  message: string;
  location?: WarningLocation;
}

export interface ImportReport {
  sourceVersion: 4 | 5;
  stats: { rounds: number; themes: number; questions: number; media: number };
  warnings: ImportWarning[];
}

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

export type SiqImportErrorCode =
  | 'not_zip'
  | 'too_large'
  | 'no_content_xml'
  | 'invalid_xml'
  | 'unsupported_version'
  | 'invalid_package';

/** Фатальная ошибка импорта. Сообщение безопасно показывать пользователю. */
export class SiqImportError extends Error {
  readonly code: SiqImportErrorCode;

  constructor(code: SiqImportErrorCode, message: string) {
    super(message);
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
  warn(code: ImportWarningCode, message: string, location?: WarningLocation): void;
}
