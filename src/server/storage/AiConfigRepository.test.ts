import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAiConfig } from './AiConfigRepository.ts';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'buzzr-ai-')); });
afterEach(() => rm(dir, { recursive: true, force: true }));

async function load(content?: string) {
  const file = join(dir, 'ai.json');
  if (content !== undefined) await writeFile(file, content);
  const logger = { info: vi.fn(), warn: vi.fn() };
  return { config: await loadAiConfig(file, logger), logger };
}

describe('loadAiConfig', () => {
  it('обязательны адрес и модель, остальное по умолчанию', async () => {
    const { config, logger } = await load('\uFEFF{"baseUrl":"http://localhost:11434/v1","model":"m"}');
    expect(config).toEqual({ baseUrl: 'http://localhost:11434/v1', model: 'm', extraBody: {}, jsonMode: true });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('нет файла — нет подключения, это не ошибка', async () => {
    const { config, logger } = await load();
    expect(config).toBeNull();
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it.each([
    ['не JSON', '{"apiKey":"sk-secret" "model":"m"}', 'JSON'],
    ['не http', '{"baseUrl":"file:///etc","apiKey":"sk-secret","model":"m"}', 'baseUrl'],
    ['пустая модель', '{"baseUrl":"https://a.b/v1","apiKey":"sk-secret","model":""}', 'model'],
    ['параметры — не объект', '{"baseUrl":"https://a.b/v1","apiKey":"sk-secret","model":"m","extraBody":[]}', 'extraBody'],
    ['опечатка в поле', '{"baseUrl":"https://a.b/v1","api_key":"sk-secret","model":"m"}', 'api_key'],
  ])('%s — подключения нет, в логе причина без ключа', async (_name, content, reason) => {
    const { config, logger } = await load(content);
    expect(config).toBeNull();
    const logged = JSON.stringify(logger.warn.mock.calls);
    expect(logged).toContain(reason);
    expect(logged).not.toContain('sk-secret');
  });
});
