import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameRecord } from '../../shared/game/index.ts';
import { GameHistoryRepository } from './GameHistoryRepository.ts';

let dir: string;
let games: string;
const logger = { warn: vi.fn() };

const record = (id: string, minute: number): GameRecord => ({
  formatVersion: 1, id, packId: 'pk', packName: 'Пакет', rounds: 1, questions: 1,
  startedAt: new Date(Date.UTC(2026, 11, 23, 18, minute)).toISOString(),
  finishedAt: new Date(Date.UTC(2026, 11, 23, 19, minute)).toISOString(),
  players: [{ id: 'p1', name: 'Аня', enteredName: 'Аня', color: 0, score: 100, correct: 1, wrong: 0 }],
  answers: [{ playerId: 'p1', round: 0, theme: 'Т', price: 100, correct: true, delta: 100 }],
  ratings: [],
});

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'buzzr-history-'));
  games = join(dir, 'history', 'games');
  logger.warn.mockClear();
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('GameHistoryRepository', () => {
  it('пишет партии и отдаёт их без лога ответов, новые первыми; повторная запись обновляет партию', async () => {
    const repo = new GameHistoryRepository(games);
    expect(await repo.list()).toEqual([]);
    await Promise.all([repo.save(record('a', 1)), repo.save(record('b', 2))]);
    await repo.save({ ...record('a', 1), ratings: [5] });
    const list = await repo.list();
    expect(list.map((game) => game.id)).toEqual(['b', 'a']);
    expect(list[1]).toMatchObject({ ratings: [5] });
    expect(list[0]).not.toHaveProperty('answers');
    expect(list[0]?.players[0]).toMatchObject({ score: 100, scoreBeforeFinal: 100 });
  });

  it('отдаёт партию с логом ответов; нет файла или он битый — null', async () => {
    const repo = new GameHistoryRepository(games);
    await repo.save(record('a', 1));
    await writeFile(join(games, 'bad.json'), '{oops');
    expect(await repo.get('a')).toEqual(record('a', 1));
    expect(await repo.get('bad')).toBeNull();
    expect(await repo.get('none')).toBeNull();
    await expect(repo.get('../x')).rejects.toThrow();
  });

  it('хранит последние партии в пределах лимита', async () => {
    const repo = new GameHistoryRepository(games, logger, 2);
    for (const [id, minute] of [['a', 1], ['b', 2], ['c', 3]] as const) await repo.save(record(id, minute));
    expect((await repo.list()).map((game) => game.id)).toEqual(['c', 'b']);
  });

  it('битый файл пропускается с записью в журнал', async () => {
    const repo = new GameHistoryRepository(games, logger);
    await repo.save(record('a', 1));
    await writeFile(join(games, 'bad.json'), '{oops');
    await writeFile(join(games, 'odd.json'), JSON.stringify(record('other', 2)));
    expect((await repo.list()).map((game) => game.id)).toEqual(['a']);
    expect(logger.warn).toHaveBeenCalledTimes(2);
  });

  it('удаление и очистка не трогают старые записи пакетов и архивы', async () => {
    const history = join(dir, 'history');
    await mkdir(history, { recursive: true });
    const legacy = `${'a'.repeat(64)}.json`;
    await writeFile(join(history, legacy), '{}');
    await writeFile(join(history, `${'a'.repeat(64)}.siq`), 'zip');
    const repo = new GameHistoryRepository(games);
    await repo.save(record('a', 1));
    await repo.save(record('b', 2));
    await repo.remove('a');
    expect((await repo.list()).map((game) => game.id)).toEqual(['b']);
    await repo.clear();
    expect(await repo.list()).toEqual([]);
    expect((await readdir(history)).sort()).toEqual([legacy, `${'a'.repeat(64)}.siq`, 'games'].sort());
  });

  it('id из ввода не превращается в путь', async () => {
    const repo = new GameHistoryRepository(games);
    await expect(repo.remove('../x')).rejects.toThrow();
  });
});
