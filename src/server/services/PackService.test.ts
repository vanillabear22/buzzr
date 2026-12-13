import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PackSummary } from '../../shared/protocol/index.ts';
import { importSiq, SiqImportError } from '../../shared/siq/index.ts';
import { buildSiq } from '../../shared/siq/testing/buildSiq.ts';
import { PackRepository } from '../storage/PackRepository.ts';
import { importInWorker, PackService } from './PackService.ts';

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

  it('id — sha256 файла; тот же файл второй раз не разбирается', async () => {
    const parse = vi.fn(importInWorker);
    const counted = new PackService(new PackRepository(join(dir, 'packs')), undefined, parse);
    const bytes = siq();
    const first = await counted.importSiq(bytes);
    expect(first.summary.id).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(await counted.importSiq(bytes)).toEqual(first);
    expect(parse).toHaveBeenCalledOnce();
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

  it('история: битая запись пропускается, остальные видны', async () => {
    const { summary } = await service.importSiq(siq());
    await service.recordPlayed(summary, 0, new Set());
    const history = join(dir, 'history');
    await writeFile(join(history, 'a'.repeat(64) + '.json'), '{не json');
    await writeFile(join(history, 'a'.repeat(64) + '.siq'), '');
    expect((await service.history.list()).map((entry) => entry.name)).toEqual(['Тест']);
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

  it('.siq только в истории с импорта; кэш пересобирается из него', async () => {
    const { summary } = await service.importSiq(siq());
    expect(await readdir(join(dir, 'history'))).toEqual([`${summary.id}.siq`]);
    expect(await readdir(join(dir, 'packs', summary.id))).not.toContain('source.siq');
    expect(await service.history.list()).toEqual([]);

    await rm(join(dir, 'packs', summary.id), { recursive: true });
    const rebuilt = await service.get(summary.id);
    expect(rebuilt?.pack.name).toBe('Тест');
    expect(Object.keys(rebuilt?.media ?? {})).toEqual(['Images/pic.png']);
  });

  it('remove несыгранного пакета удаляет и .siq, сыгранного — оставляет историю', async () => {
    const unplayed = await service.importSiq(siq('Новый'));
    const played = await service.importSiq(siq('Сыгранный'));
    await service.recordPlayed(played.summary, 0, new Set([played.summary.id]));
    await service.remove(unplayed.summary.id);
    await service.remove(played.summary.id);
    expect((await readdir(join(dir, 'history'))).sort()).toEqual([`${played.summary.id}.json`, `${played.summary.id}.siq`].sort());
    expect((await service.get(played.summary.id))?.pack.name).toBe('Сыгранный');
  });

  it('init удаляет несыгранные .siq, не нужные комнатам', async () => {
    const kept = await service.importSiq(siq('Нужный'));
    const dropped = await service.importSiq(siq('Лишний'));
    await service.init(new Set([kept.summary.id]));
    expect(await readdir(join(dir, 'history'))).toEqual([`${kept.summary.id}.siq`]);
    expect(dropped.summary.id).not.toBe(kept.summary.id);
  });

  it('история хранит последние 20 пакетов; .siq пакета в комнате остаётся', async () => {
    const ids: string[] = [];
    // без потоков: 22 импорта в worker не укладываются в таймаут теста
    service = new PackService(new PackRepository(join(dir, 'packs')), undefined, (bytes) => Promise.resolve(importSiq(bytes)));
    for (let i = 0; i < 22; i += 1) {
      const { summary } = await service.importSiq(siq(`П${i}`));
      await service.recordPlayed(summary, i * 1000, new Set([ids[0] ?? summary.id]));
      ids.push(summary.id);
    }
    const entries = await service.history.list();
    expect(entries).toHaveLength(20);
    expect(entries.at(-1)?.name).toBe('П2');
    const files = await readdir(join(dir, 'history'));
    expect(files).toContain(`${ids[0]}.siq`);
    expect(files).not.toContain(`${ids[0]}.json`);
    expect(files.some((f) => f.startsWith(ids[1]!))).toBe(false);
  });

  it('удаление из истории не трогает .siq пакета в комнате', async () => {
    const { summary } = await service.importSiq(siq());
    await service.recordPlayed(summary, 0, new Set());
    await service.history.remove(summary.id, new Set([summary.id]));
    expect(await readdir(join(dir, 'history'))).toEqual([`${summary.id}.siq`]);
    await service.history.clear(new Set());
    expect(await readdir(join(dir, 'history'))).toEqual([`${summary.id}.siq`]);
  });
});
