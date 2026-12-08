import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PackSummary } from '../../shared/protocol/index.ts';
import { SiqImportError } from '../../shared/siq/index.ts';
import { buildSiq } from '../../shared/siq/testing/buildSiq.ts';
import { PackRepository } from '../storage/PackRepository.ts';
import { PackService } from './PackService.ts';

const NS = 'https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd';
const xml = (name: string) => `<?xml version="1.0" encoding="utf-8"?>
<package name="${name}" version="5" xmlns="${NS}"><rounds><round name="Р"><themes><theme name="Т"><questions>
<question price="100"><params><param name="question" type="content"><item>Что?</item><item type="image" isRef="True">pic.png</item></param></params><right><answer>О</answer></right></question>
</questions></theme></themes></round></rounds></package>`;
const IMAGE = new Uint8Array(50);
const siq = (name = 'Тест') => buildSiq({ contentXml: xml(name), files: { 'Images/pic.png': IMAGE } });

let dir: string;
let service: PackService;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'buzzr-svc-'));
  service = new PackService(new PackRepository(join(dir, 'packs')));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('PackService', () => {
  it('importSiq сохраняет пакет и считает summary', async () => {
    const { summary, report } = await service.importSiq(siq());
    expect(PackSummary.safeParse(summary).success).toBe(true);
    expect(summary).toMatchObject({ name: 'Тест', rounds: 1, questions: 1, mediaCount: 1, warnings: 0, sourceVersion: 5 });
    expect(summary.sizeBytes).toBeGreaterThan(IMAGE.byteLength);
    expect(report.stats.media).toBe(1);
  });

  it('SiqImportError пробрасывается, на диске ничего не остаётся', async () => {
    await expect(service.importSiq(new Uint8Array([1, 2, 3]))).rejects.toBeInstanceOf(SiqImportError);
    expect(await service.list()).toEqual([]);
  });

  it('get возвращает проверенный Pack, null для неизвестного и невалидного id', async () => {
    const { summary } = await service.importSiq(siq());
    const found = await service.get(summary.id);
    expect(found?.pack.name).toBe('Тест');
    expect(found?.summary).toEqual(summary);
    expect(await service.get('0'.repeat(32))).toBeNull();
    expect(await service.get('../x')).toBeNull();
  });

  it('list сортирует по importedAt по убыванию', async () => {
    const a = await service.importSiq(siq('A'));
    await new Promise((r) => setTimeout(r, 5));
    const b = await service.importSiq(siq('B'));
    expect((await service.list()).map((s) => s.id)).toEqual([b.summary.id, a.summary.id]);
  });

  it('remove удаляет папку', async () => {
    const { summary } = await service.importSiq(siq());
    expect(await service.remove(summary.id)).toBe(true);
    expect(await service.remove(summary.id)).toBe(false);
    expect(await readdir(join(dir, 'packs'))).toEqual([]);
  });

  it('resolveMedia: файл, неизвестный src, невалидный id', async () => {
    const { summary } = await service.importSiq(siq());
    const file = await service.resolveMedia(summary.id, 'Images/pic.png');
    expect(file?.filePath).toBe('0001.png');
    expect(await service.resolveMedia(summary.id, 'Images/x.png')).toBeNull();
    expect(await service.resolveMedia('../x', 'Images/pic.png')).toBeNull();
    expect(await service.remove('../x')).toBe(false);
  });
});
