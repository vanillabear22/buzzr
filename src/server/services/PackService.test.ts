import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PackSummary } from '../../shared/protocol/index.ts';
import { importSiq, SiqImportError } from '../../shared/siq/index.ts';
import { buildSiq } from '../../shared/siq/testing/buildSiq.ts';
import { PackRepository } from '../storage/PackRepository.ts';
import { exportInWorker, importInWorker, PackService } from './PackService.ts';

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
  it('собирает проверенный архив вне главного потока', async () => {
    const { pack, media } = importSiq(siq());
    expect(importSiq(await exportInWorker({ pack, media })).pack).toEqual(pack);
    await expect(exportInWorker({ pack, media: [] })).rejects.toMatchObject({ code: 'export_failed' });
  });
  it('importSiq сохраняет пакет и считает summary', async () => {
    const { summary, report } = await service.importSiq(siq());
    expect(PackSummary.safeParse(summary).success).toBe(true);
    expect(summary).toMatchObject({ name: 'Тест', rounds: 1, questions: 1, mediaCount: 1, warnings: 0, sourceVersion: 5 });
    expect(summary.sizeBytes).toBeGreaterThan(IMAGE.byteLength);
    expect(report.stats.media).toBe(1);
  });

  it('id — sha256 файла; тот же файл второй раз не разбирается', async () => {
    const parse = vi.fn(importInWorker);
    const counted = new PackService(new PackRepository(join(dir, 'packs')), parse);
    const bytes = siq();
    const first = await counted.importSiq(bytes);
    expect(first.summary.id).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(await counted.importSiq(bytes)).toEqual(first);
    expect(parse).toHaveBeenCalledOnce();
  });

  it('importDraft сохраняет снимок черновика без неиспользуемых медиа', async () => {
    const { pack, media } = importSiq(siq());
    const unused = { path: 'Images/unused.png', data: new Uint8Array(7) };
    const { summary, report } = await service.importDraft({ pack, media: [...media, unused] });
    expect(PackSummary.safeParse(summary).success).toBe(true);
    expect(summary).toMatchObject({ name: 'Тест', rounds: 1, questions: 1, mediaCount: 1, warnings: 0, sourceVersion: 'draft' });
    expect(report).toEqual({ sourceVersion: 'draft', stats: { rounds: 1, themes: 1, questions: 1, media: 1 }, warnings: [] });
    expect((await service.get(summary.id))?.pack).toEqual(pack);
    expect(Object.keys((await service.get(summary.id))!.media)).toEqual(['Images/pic.png']);
  });

  it('id снимка — по содержимому: тот же снимок не публикуется второй раз, правка даёт новый', async () => {
    const { pack, media } = importSiq(siq());
    const first = await service.importDraft({ pack, media });
    const unused = { path: 'Images/unused.png', data: new Uint8Array(7) };
    expect(await service.importDraft({ pack, media: [...media, unused] })).toEqual(first);
    const renamed = await service.importDraft({ pack: { ...pack, name: 'Другое' }, media });
    expect(renamed.summary.id).not.toBe(first.summary.id);
    const changedImage = await service.importDraft({ pack, media: [{ ...media[0]!, data: new Uint8Array(51) }] });
    expect(changedImage.summary.id).not.toBe(first.summary.id);
  });

  it('init при старте удаляет пакеты, которые не нужны восстановленным комнатам', async () => {
    const kept = await service.importSiq(siq('Нужный'));
    const dropped = await service.importSiq(siq('Лишний'));
    await service.init(new Set([kept.summary.id]));
    expect(await service.get(kept.summary.id)).not.toBeNull();
    expect(await service.get(dropped.summary.id)).toBeNull();
  });

  it('SiqImportError пробрасывается, на диске ничего не остаётся', async () => {
    await expect(service.importSiq(new Uint8Array([1, 2, 3]))).rejects.toBeInstanceOf(SiqImportError);
    expect(await readdir(join(dir, 'packs')).catch(() => [])).toEqual([]);
  });

  it('get возвращает проверенный Pack, null для неизвестного и невалидного id', async () => {
    const { summary } = await service.importSiq(siq());
    const found = await service.get(summary.id);
    expect(found?.pack.name).toBe('Тест');
    expect(found?.summary).toEqual(summary);
    expect(await service.get('0'.repeat(32))).toBeNull();
    expect(await service.get('../x')).toBeNull();
  });

  it('info возвращает сведения о структуре пакета без вопросов и ответов', async () => {
    const { summary, report } = await service.importSiq(siq());
    const info = await service.info(summary.id);
    expect(info).toMatchObject({
      summary, report, authors: [], tags: [],
      rounds: [{ name: 'Р', kind: 'standard', themes: [{ name: 'Т', questions: 1 }] }],
    });
    expect(JSON.stringify(info)).not.toContain('Что?');
  });

  it('remove удаляет папку', async () => {
    const { summary } = await service.importSiq(siq());
    expect(await service.remove(summary.id)).toBe(true);
    expect(await service.remove(summary.id)).toBe(false);
    expect(await readdir(join(dir, 'packs'))).toEqual([]);
  });

  it('remove сохраняет файлы без сводки импорта Buzzr', async () => {
    const root = join(dir, 'packs');
    const unrelated = join(root, 'backup');
    await mkdir(unrelated, { recursive: true });
    await writeFile(join(unrelated, 'original.siq'), siq());
    expect(await service.remove('backup')).toBe(false);
    expect(await readdir(unrelated)).toEqual(['original.siq']);
  });

  it('resolveMedia: по случайному имени; исходный путь, неизвестное имя и невалидный id — null', async () => {
    const { summary } = await service.importSiq(siq());
    const media = (await service.get(summary.id))?.media ?? {};
    const name = media['Images/pic.png'];
    expect(name).toMatch(/^[a-f0-9]{32}\.png$/);
    expect((await service.resolveMedia(summary.id, name!))?.filePath).toBe(name);
    expect(await service.resolveMedia(summary.id, 'Images/pic.png')).toBeNull();
    expect(await service.resolveMedia(summary.id, 'pic.png')).toBeNull();
    expect(await service.resolveMedia('../x', name!)).toBeNull();
    expect(await service.remove('../x')).toBe(false);
  });

  it('после перезапуска доступны только пакеты комнат, архив не сохраняется', async () => {
    const { summary } = await service.importSiq(siq());
    const dropped = await service.importSiq(siq('Лишний'));
    const restarted = new PackService(new PackRepository(join(dir, 'packs')));
    await restarted.init(new Set([summary.id]));
    expect((await restarted.get(summary.id))?.pack.name).toBe('Тест');
    expect(await restarted.get(dropped.summary.id)).toBeNull();
    expect(await readdir(dir)).not.toContain('history');
    await restarted.remove(summary.id);
    expect(await restarted.get(summary.id)).toBeNull();
  });
});
