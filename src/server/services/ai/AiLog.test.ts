import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiLog, type AiCall } from './AiLog.ts';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'buzzr-ai-log-')); });
afterEach(() => rm(dir, { recursive: true, force: true }));

const NOW = Date.parse('2026-12-27T12:00:00Z');
const call: AiCall = {
  at: NOW, game: 'g', purpose: 'judge', model: 'm', messages: [{ role: 'user', content: 'вопрос' }], response: '{}',
  inputTokens: 10, outputTokens: 2, ms: 40, outcome: 'ok',
};

describe('AiLog', () => {
  it('строка на вызов в файле дня', async () => {
    const log = new AiLog(join(dir, 'log'), { error: vi.fn() });
    log.write(call);
    log.write({ ...call, cost: 0.01, outcome: 'ai_unreachable' });
    await log.flush();
    const lines = (await readFile(join(dir, 'log', '2026-12-27.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line) as object);
    expect(lines).toMatchObject([{ time: '2026-12-27T12:00:00.000Z', game: 'g', outcome: 'ok' }, { cost: 0.01, outcome: 'ai_unreachable' }]);
    expect(lines[0]).not.toHaveProperty('cost');
  });

  it('при запуске удаляются записи старше 30 дней, чужие файлы остаются', async () => {
    for (const name of ['2026-11-26.jsonl', '2026-11-27.jsonl', '2026-12-26.jsonl', 'notes.txt']) await writeFile(join(dir, name), '');
    const log = new AiLog(dir, { error: vi.fn() });
    log.removeOld(NOW);
    await log.flush();
    expect((await readdir(dir)).sort()).toEqual(['2026-11-27.jsonl', '2026-12-26.jsonl', 'notes.txt']);
  });

  it('сбой диска — только в лог, следующие записи идут', async () => {
    const busy = join(dir, 'busy');
    await writeFile(busy, 'это файл, а не папка');
    const logger = { error: vi.fn() };
    const log = new AiLog(busy, logger);
    expect(() => log.write(call)).not.toThrow();
    await log.flush();
    expect(logger.error).toHaveBeenCalledTimes(1);
    await rm(busy);
    log.write(call);
    await log.flush();
    expect(await readdir(busy)).toEqual(['2026-12-27.jsonl']);
  });
});
