import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PackSummary } from '../../shared/protocol/index.ts';
import type { ImportReport } from '../../shared/siq/index.ts';
import { PackRepository } from './PackRepository.ts';


const report: ImportReport = { sourceVersion: 5, stats: { rounds: 1, themes: 1, questions: 1, media: 2 }, warnings: [] };
const summaryOf = (id: string): PackSummary => ({
  id,
  name: 'П',
  rounds: 1,
  questions: 1,
  mediaCount: 2,
  sizeBytes: 10,
  importedAt: '2025-01-01T00:00:00.000Z',
  sourceVersion: 5,
  warnings: 0,
});

let n = 0;
const newId = () => `p${++n}`;

let dir: string;
let repo: PackRepository;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'buzzr-repo-'));
  repo = new PackRepository(join(dir, 'packs'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

async function saveSample(id = newId()): Promise<string> {
  await repo.save(id, {
    pack: { name: 'П' },
    summary: summaryOf(id),
    report,
    media: [
      { path: 'Images/A.PNG', data: new Uint8Array([1]) },
      { path: 'Images/a.png', data: new Uint8Array([2]) },
      { path: 'Images/weird.<ext>', data: new Uint8Array([3]) },
    ],
  });
  return id;
}

describe('PackRepository', () => {
  it('скрывает незавершённый импорт и очищает его после перезапуска', async () => {
    const saved = await saveSample();
    const id = newId();
    const partial = join(repo.root, id);
    await mkdir(partial);
    await writeFile(join(partial, 'summary.pending'), JSON.stringify(summaryOf(id)));
    await writeFile(join(partial, 'media.json'), JSON.stringify({ 'Images/a.png': '0001.png' }));
    expect(await repo.list()).toEqual([summaryOf(saved)]);
    expect(await repo.resolveMedia(id, '0001.png')).toBeNull();
    await new PackRepository(repo.root).init();
    expect(await readdir(repo.root)).toEqual([saved]);
  });

  it('хранит медиа под случайными именами; регистр-близнецы не сливаются; по исходному пути не отдаёт', async () => {
    const id = await saveSample();
    const names = (await repo.readMedia(id))!;
    expect(Object.values(names)).toEqual([
      expect.stringMatching(/^[a-f0-9]{32}\.png$/), expect.stringMatching(/^[a-f0-9]{32}\.png$/), expect.stringMatching(/^[a-f0-9]{32}$/),
    ]);
    const a = await repo.resolveMedia(id, names['Images/A.PNG']!);
    const b = await repo.resolveMedia(id, names['Images/a.png']!);
    expect([...(await readFile(join(a!.root, a!.filePath)))]).toEqual([1]);
    expect([...(await readFile(join(b!.root, b!.filePath)))]).toEqual([2]);
    expect(await repo.resolveMedia(id, 'Images/a.png')).toBeNull();
    expect(await repo.resolveMedia(id, 'constructor')).toBeNull();
    expect((await readdir(join(dir, 'packs', id))).sort()).toEqual([
      'media',
      'media.json',
      'pack.json',
      'report.json',
      'summary.json',
    ]);
  });

  it('list игнорирует .tmp-*, init их удаляет', async () => {
    const id = await saveSample();
    await mkdir(join(dir, 'packs', '.tmp-dead'), { recursive: true });
    expect((await repo.list()).map((s) => s.id)).toEqual([id]);

    const fresh = new PackRepository(join(dir, 'packs'));
    await fresh.init();
    expect(await readdir(join(dir, 'packs'))).toEqual([id]);
  });

  it('readSummary/readPack: чтение и null для отсутствующего или невалидного id', async () => {
    const id = await saveSample();
    expect((await repo.readSummary(id))?.id).toBe(id);
    expect(await repo.readPack(id)).toEqual({ name: 'П' });
    expect(await repo.readPack('nope')).toBeNull();
    expect(await repo.readPack('../x')).toBeNull();
  });

  it('remove: true один раз, потом false; невалидный id — false', async () => {
    const id = await saveSample();
    expect(await repo.remove(id)).toBe(true);
    expect(await repo.remove(id)).toBe(false);
    expect(await repo.readMedia(id)).toBeNull();
    expect(await repo.remove('../packs')).toBe(false);
  });
});
