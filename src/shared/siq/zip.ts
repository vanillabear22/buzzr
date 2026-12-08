import { unzipSync, type UnzipFileInfo } from 'fflate';
import { SiqImportError } from './types.ts';

/** `decodeURIComponent`, а при ошибке (битая последовательность `%`) — исходная строка. */
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const nfc = (value: string): string => value.normalize('NFC');

export interface ZipEntry {
  /** Декодированный путь записи в NFC: `Images/Снимок.png`. */
  path: string;
  data: Uint8Array;
}

export interface ZipIndex {
  /**
   * Ищет файл `folder/name`: точное совпадение → с декодированием имени → без учёта регистра.
   * Папка в архиве может отличаться регистром, имя может быть URL-кодировано.
   */
  find(folder: string, name: string): ZipEntry | undefined;
  /** Файл в корне архива (без учёта регистра имени). */
  findRoot(name: string): ZipEntry | undefined;
}

const DEFAULT_MAX_UNCOMPRESSED_BYTES = 1024 ** 3;
const MEDIA_FOLDERS_LOWER = new Set(['images', 'audio', 'video', 'html']);

export interface OpenZipOptions {
  /** Лимит суммарного распакованного размера нужных файлов. По умолчанию 1 ГиБ. */
  maxUncompressedBytes?: number;
}

/** Имя записи → сегменты пути (разделитель `/` или `\`, как пишут Compress-Archive и старый .NET). */
const splitEntryName = (name: string): string[] => name.split(/[\\/]/).filter((s) => s !== '');

/** Нужна ли запись: `content.xml` в корне или файл в папке медиа (без учёта регистра, имя декодируется). */
function isNeededEntry(name: string): boolean {
  if (/[\\/]$/.test(name)) return false;
  const segments = splitEntryName(name).map((s) => safeDecode(s).toLowerCase());
  if (segments.length === 1) return segments[0] === 'content.xml';
  return MEDIA_FOLDERS_LOWER.has(segments[0] ?? '');
}

/**
 * Распаковывает только нужные записи и строит индекс файлов. Не-ZIP → `not_zip`,
 * превышение лимита распакованного размера → `too_large`.
 */
export function openZip(bytes: Uint8Array, options: OpenZipOptions = {}): ZipIndex {
  const limit = options.maxUncompressedBytes ?? DEFAULT_MAX_UNCOMPRESSED_BYTES;
  let total = 0;
  const filter = (file: UnzipFileInfo): boolean => {
    if (!isNeededEntry(file.name)) return false;
    total += file.originalSize;
    if (total > limit) {
      throw new SiqImportError('too_large', 'Пакет слишком большой: размер распакованных файлов превышает допустимый.');
    }
    return true;
  };

  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter });
  } catch (error) {
    if (error instanceof SiqImportError) throw error;
    throw new SiqImportError('not_zip', 'Файл не является архивом .siq (ZIP).');
  }

  const raw = new Map<string, ZipEntry>();
  const decoded = new Map<string, ZipEntry>();
  const lower = new Map<string, ZipEntry>();

  for (const [name, data] of Object.entries(files)) {
    const segments = splitEntryName(name);
    const entry: ZipEntry = { path: segments.map((s) => nfc(safeDecode(s))).join('/'), data };
    const rawKey = segments.map(nfc).join('/');
    if (!raw.has(rawKey)) raw.set(rawKey, entry);
    if (!decoded.has(entry.path)) decoded.set(entry.path, entry);
    const lowerKey = entry.path.toLowerCase();
    if (!lower.has(lowerKey)) lower.set(lowerKey, entry);
  }

  return {
    find(folder, name) {
      const decodedName = safeDecode(name);
      const candidates = [name, decodedName].map((n) => nfc(`${folder}/${n}`));
      return (
        raw.get(candidates[0] ?? '') ??
        decoded.get(candidates[1] ?? '') ??
        decoded.get(candidates[0] ?? '') ??
        lower.get((candidates[1] ?? '').toLowerCase()) ??
        lower.get((candidates[0] ?? '').toLowerCase())
      );
    },
    findRoot(name) {
      return lower.get(nfc(name).toLowerCase());
    },
  };
}
