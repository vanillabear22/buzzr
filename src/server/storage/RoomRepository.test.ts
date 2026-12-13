import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLobby } from '../../shared/game/index.ts';
import { RoomRepository, type SavedRoom } from './RoomRepository.ts';

let dir: string;
let repo: RoomRepository;
const logger = { error: vi.fn() };

const room = (code: string, hostToken = 'h'): SavedRoom => ({
  state: createLobby(code), hostToken, playerTokens: [['t', 'p']], selected: '10.0.0.2', screenKey: 'KEYKEY12', savedAt: 5,
});

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'buzzr-rooms-'));
  repo = new RoomRepository(join(dir, 'rooms'), logger);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('RoomRepository', () => {
  it('сохраняет последнее состояние, читает его обратно, удаляет', async () => {
    repo.save(room('ABCD', 'old'));
    repo.save(room('ABCD', 'new'));
    await repo.flush();
    expect(await repo.loadAll()).toEqual([room('ABCD', 'new')]);
    repo.remove('ABCD');
    await repo.flush();
    expect(await repo.loadAll()).toEqual([]);
  });

  it('файл не по схеме — в broken/, остальные читаются', async () => {
    repo.save(room('ABCD'));
    await repo.flush();
    await writeFile(join(dir, 'rooms', 'WXYZ.json'), '{"state":1}');
    expect((await repo.loadAll()).map((r) => r.state.code)).toEqual(['ABCD']);
    expect(await readdir(join(dir, 'rooms', 'broken'))).toEqual(['WXYZ.json']);
  });
});
