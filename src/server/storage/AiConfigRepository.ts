import { readFile } from 'node:fs/promises';
import { z } from 'zod';

/** Подключение к модели: любой OpenAI-совместимый API. Файл `data/ai.json` пишут руками, поэтому опечатка в имени поля — ошибка. */
const AiConfig = z.strictObject({
  baseUrl: z.url({ protocol: /^https?$/ }),
  apiKey: z.string().min(1).optional(),
  model: z.string().min(1),
  /** Особенности сервиса: добавляется к каждому запросу. */
  extraBody: z.record(z.string(), z.unknown()).default({}),
  /** `false` — сервис не умеет JSON-режим. */
  jsonMode: z.boolean().default(true),
});
export type AiConfig = z.infer<typeof AiConfig>;

interface Logger {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
}

/** `null` — подключения нет: файла нет или он не читается, причина в логе. Содержимое файла в лог не попадает: в нём ключ. */
export async function loadAiConfig(file: string, logger: Logger): Promise<AiConfig | null> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') logger.info({ file }, 'ai is not configured');
    else logger.warn({ file, code }, 'ai config not read');
    return null;
  }
  let json: unknown;
  try {
    // Блокнот может сохранить файл с BOM
    json = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    // текст ошибки JSON.parse цитирует файл вместе с ключом
    logger.warn({ file }, 'ai config is not valid JSON');
    return null;
  }
  const parsed = AiConfig.safeParse(json);
  if (parsed.success) return parsed.data;
  logger.warn({ file, reason: z.prettifyError(parsed.error) }, 'ai config is invalid');
  return null;
}
