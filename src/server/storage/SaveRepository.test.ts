import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLobby } from '../../shared/game/index.ts';
import { SaveRepository, type RoomSave } from './SaveRepository.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'buzzr-saves-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function sample(code = 'ABCD'): RoomSave {
  const state = createLobby(code);
  state.players.push({ id: 'p1', name: 'Аня', color: 0, score: 5, connected: true });
  return { state, hostToken: 'host-token', playerTokens: { tok: 'p1' } };
}

describe('SaveRepository', () => {
  it('сохраняет и загружает состояние вместе с токенами', async () => {
    const repo = new SaveRepository(dir);
    await repo.save('ABCD', sample());
    await repo.save('EFGH', sample('EFGH'));
    const { active: all } = await repo.loadAll();
    expect(all.map((item) => item.state.code).sort()).toEqual(['ABCD', 'EFGH']);
    expect(all.find((item) => item.state.code === 'ABCD')).toEqual(sample());
  });

  it('перезапись не оставляет временных файлов', async () => {
    const repo = new SaveRepository(dir);
    await repo.save('ABCD', sample());
    await repo.save('ABCD', sample());
    expect(await readdir(path.join(dir, 'saves'))).toEqual(['ABCD.json']);
  });

  it('loadAll без каталога возвращает пустой список', async () => {
    expect(await new SaveRepository(path.join(dir, 'none')).loadAll()).toEqual({ active: [], expiredPackIds: [] });
  });

  it('пропускает невалидные файлы', async () => {
    const repo = new SaveRepository(dir);
    await repo.save('ABCD', sample());
    await writeFile(path.join(dir, 'saves', 'BROK.json'), '{ not json', 'utf8');
    await writeFile(path.join(dir, 'saves', 'EFGH.json'), JSON.stringify({ state: {}, hostToken: 'x' }), 'utf8');
    // код в имени файла не совпадает с кодом состояния
    await writeFile(path.join(dir, 'saves', 'JKMN.json'), JSON.stringify(sample('ABCD')), 'utf8');
    const { active: all } = await repo.loadAll();
    expect(all.map((item) => item.state.code)).toEqual(['ABCD']);
  });

  it('для истёкших сохранений возвращает только id пакетов из валидных файлов', async () => {
    const repo = new SaveRepository(dir);
    const obsolete = sample();
    obsolete.state.pack = { id: 'obsolete', name: 'Пакет' };
    await repo.save('ABCD', obsolete);
    await repo.save('EFGH', sample('EFGH'));
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const unrelated = path.join(dir, 'saves', 'JKMN.json');
    await writeFile(unrelated, JSON.stringify({ ...obsolete, state: { ...obsolete.state, pack: { id: 'unrelated', name: 'Другой пакет' } } }));
    await utimes(unrelated, old, old);
    await utimes(path.join(dir, 'saves', 'ABCD.json'), old, old);
    const { active, expiredPackIds } = await repo.loadAll();
    expect(active.map((item) => item.state.code)).toEqual(['EFGH']);
    expect(expiredPackIds).toEqual(['obsolete']);
  });

  it('remove удаляет файл и не падает на отсутствующем', async () => {
    const repo = new SaveRepository(dir);
    await repo.save('ABCD', sample());
    await repo.remove('ABCD');
    await repo.remove('ABCD');
    expect(await repo.loadAll()).toEqual({ active: [], expiredPackIds: [] });
  });

  it('не принимает код, который не является кодом комнаты', async () => {
    const repo = new SaveRepository(dir);
    await expect(repo.save('../x', sample())).rejects.toThrow();
  });
});
