import { Unzip, UnzipInflate, unzipSync } from 'fflate';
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

interface ZipEntry {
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
/** Порция сжатых данных за шаг: распаковка одного шага ограничена (~1000× от порции). */
const PUSH_CHUNK_BYTES = 64 * 1024;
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
  // v4: цели ссылок на авторов и источников
  if (segments.length === 2 && segments[0] === 'texts') return segments[1] === 'authors.xml' || segments[1] === 'sources.xml';
  return MEDIA_FOLDERS_LOWER.has(segments[0] ?? '');
}

function concat(chunks: readonly Uint8Array[], size: number): Uint8Array {
  if (chunks.length === 1 && chunks[0]) return chunks[0];
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Распаковывает только нужные записи и строит индекс файлов. Не-ZIP → `not_zip`,
 * больше лимита реально распакованных байт → `too_large` сразу, не дожидаясь конца файла
 * (размер из заголовка архива не используется: его можно подделать).
 */
export function openZip(bytes: Uint8Array, options: OpenZipOptions = {}): ZipIndex {
  const limit = options.maxUncompressedBytes ?? DEFAULT_MAX_UNCOMPRESSED_BYTES;
  try {
    // проверка центрального каталога без распаковки: потоковый разбор не-ZIP молча пропустил бы
    unzipSync(bytes, { filter: () => false });
  } catch {
    throw new SiqImportError('not_zip');
  }

  const files: Record<string, Uint8Array> = {};
  let total = 0;
  let failure: SiqImportError | null = null;
  const unzip = new Unzip((file) => {
    if (failure || !isNeededEntry(file.name)) return;
    const chunks: Uint8Array[] = [];
    let size = 0;
    file.ondata = (error, chunk, final) => {
      if (failure) return;
      if (error) {
        failure = new SiqImportError('not_zip');
        return;
      }
      total += chunk.length;
      if (total > limit) {
        failure = new SiqImportError('too_large');
        return;
      }
      chunks.push(chunk);
      size += chunk.length;
      if (final) files[file.name] = concat(chunks, size);
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  try {
    for (let offset = 0; offset < bytes.length && !failure; offset += PUSH_CHUNK_BYTES) {
      unzip.push(bytes.subarray(offset, offset + PUSH_CHUNK_BYTES), offset + PUSH_CHUNK_BYTES >= bytes.length);
    }
  } catch {
    throw new SiqImportError('not_zip');
  }
  if (failure) throw failure;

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
