import { isSafeMediaFileName, type MediaFolder } from '../pack/index.ts';
import type { ImportWarning, ImportWarningCode, MediaFile, MediaKind, ParseContext, WarningLocation, WarningParams } from './types.ts';
import { safeDecode, type ZipIndex } from './zip.ts';

const FOLDER_BY_KIND: Record<MediaKind, MediaFolder> = {
  image: 'Images',
  audio: 'Audio',
  video: 'Video',
  html: 'Html',
};

export interface ParseSession {
  ctx: ParseContext;
  /** Накопленные предупреждения (мутируется по ходу разбора). */
  warnings: ImportWarning[];
  /** Все файлы, к которым обращались через `resolveMedia`, по `src`. */
  usedMedia: Map<string, MediaFile>;
}

/** Создаёт `ParseContext` поверх индекса архива и собирает предупреждения и использованные медиа. */
export function createParseSession(zip: ZipIndex): ParseSession {
  const warnings: ImportWarning[] = [];
  const usedMedia = new Map<string, MediaFile>();

  const warn = (code: ImportWarningCode, params?: WarningParams, location?: WarningLocation): void => {
    warnings.push({ code, ...(params ? { params } : {}), ...(location ? { location } : {}) });
  };

  const ctx: ParseContext = {
    warn,
    resolveMedia(kind, fileName, location) {
      const folder = FOLDER_BY_KIND[kind];
      if (!isSafeMediaFileName(fileName) || !isSafeMediaFileName(safeDecode(fileName))) {
        warn('unsafe_media_path', { file: fileName }, location);
        return null;
      }
      const entry = zip.find(folder, fileName);
      const name = entry?.path.slice(entry.path.lastIndexOf('/') + 1);
      if (!entry || !name || !isSafeMediaFileName(name)) {
        warn('missing_media', { file: fileName, folder }, location);
        return null;
      }
      const path = `${folder}/${name}`;
      if (!usedMedia.has(path)) usedMedia.set(path, { path, data: entry.data });
      return path;
    },
  };

  return { ctx, warnings, usedMedia };
}
