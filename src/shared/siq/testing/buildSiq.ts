import { strToU8, zipSync } from 'fflate';

export interface BuildSiqInput {
  contentXml: string;
  /** Файлы архива: путь (можно уже URL-кодированный) → содержимое. Строки кодируются в UTF-8. */
  files?: Record<string, Uint8Array | string>;
}

/** Собирает .siq в памяти. Только для тестов. */
export function buildSiq({ contentXml, files = {} }: BuildSiqInput): Uint8Array {
  const entries: Record<string, Uint8Array> = { 'content.xml': strToU8(contentXml) };
  for (const [path, data] of Object.entries(files)) {
    entries[path] = typeof data === 'string' ? strToU8(data) : data;
  }
  return zipSync(entries);
}
