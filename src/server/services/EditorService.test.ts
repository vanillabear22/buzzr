import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DraftRepository } from '../storage/DraftRepository.ts';
import { createEditorService, EditorService } from './EditorService.ts';
import { buildSiq } from '../../shared/siq/testing/buildSiq.ts';
import { importSiq } from '../../shared/siq/index.ts';

let root: string;
let service: EditorService;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'buzzr-edit-'));
  service = new EditorService(new DraftRepository(root));
});
afterEach(() => rm(root, { recursive: true, force: true }));

it('отклоняет чужое вложение и активный контент', async () => {
  const a = await service.create();
  const b = await service.create();
  const { path } = await service.upload(a.id, png);
  expect((await service.read(a.id, path)).data).toEqual(png);
  await expect(service.read(b.id, path)).rejects.toMatchObject({ code: 'not_found' });
  await expect(service.read(a.id, '../draft.json')).rejects.toMatchObject({ code: 'not_found' });
  await expect(service.save(b, { ...b.draft, logo: path })).rejects.toMatchObject({ code: 'invalid_file' });
  await expect(service.upload(a.id, Buffer.from('<svg/>'))).rejects.toMatchObject({ code: 'unsupported_media' });
});

it('конкурирующая запись отклоняется, копия независима от удаления исходника', async () => {
  const a = await service.create();
  const { path } = await service.upload(a.id, png);
  const first = service.save(a, { ...a.draft, name: 'A' });
  const stale = service.save(a, { ...a.draft, name: 'B' });
  await expect(stale).rejects.toMatchObject({ code: 'revision_conflict' });
  const copy = await service.save(a, { ...a.draft, name: 'B', logo: path }, true);
  await service.remove(await first);
  await expect(service.save(a, a.draft)).rejects.toMatchObject({ code: 'not_found' });
  expect((await service.read(copy.id, copy.draft.logo!)).data).toEqual(png);
  expect(await service.list()).toMatchObject([{ name: 'B' }]);
  expect((await service.list())[0]!.issues).toBeGreaterThan(0);
  expect(Object.keys((await service.list())[0]!)).not.toContain('draft');
  await expect(service.snapshot(copy)).rejects.toMatchObject({ code: 'draft_invalid' });
});

it('подтверждает импорт, отменяет и выдаёт неизменяемый снимок выбранной версии', async () => {
  const bytes = buildSiq({ contentXml: `<package version="5" name="А"><rounds><round name="Р"><themes>
    <theme name="Т"><questions><question price="1"><params><param name="question" type="content"><item>В</item></param></params>
    <right><answer>О</answer></right></question></questions></theme></themes></round></rounds></package>` });
  const preview = await service.preview(bytes);
  expect(await service.confirm(preview.importId, false)).toBeNull();
  expect(await service.list()).toEqual([]);
  const a = (await service.confirm((await service.preview(bytes)).importId, true))!;
  const snapshot = service.snapshot(a);
  const updated = await service.save(a, { ...a.draft, name: 'Б' });
  expect((await snapshot).pack.name).toBe('А');
  await expect(service.export(a)).rejects.toMatchObject({ code: 'revision_conflict' });
  expect(importSiq(await service.export(updated)).pack.name).toBe('Б');
  expect(await service.list()).toMatchObject([{ id: a.id, name: 'Б', issues: 0 }]);
});

it('экспорт отказывает кодом, если пакет нельзя записать в .siq', async () => {
  const doc = await service.create();
  const draft = doc.draft;
  draft.name = 'Игра';
  draft.logo = (await service.upload(doc.id, png)).path;
  draft.rounds.push({ name: 'Р', id: 'r', kind: 'standard', themes: [{
    name: 'Т', id: 't', questions: [{
      id: 'q', price: 200, type: 'simple', answers: ['Да'], wrongAnswers: [], authors: [], sources: [],
      content: [{ kind: 'text', text: 'Тест', placement: 'screen', durationSec: 1.5 }], answerContent: [],
    }],
  }] });
  const saved = await service.save(doc, draft);
  await expect(service.export(saved)).rejects.toMatchObject({ code: 'export_failed' });
});

it('переживает перезапуск после загрузки до автосохранения, не меняя ревизию', async () => {
  const doc = await service.create();
  const file = await service.upload(doc.id, png);
  const restarted = await createEditorService(root);
  expect(await restarted.get(doc.id)).toEqual(doc);
  expect((await restarted.read(doc.id, file.path)).data).toEqual(png);
  const next = await restarted.save(doc, { ...doc.draft, logo: file.path });
  expect(next.media).toEqual([file]);
  const again = await createEditorService(root);
  expect(await again.get(doc.id)).toEqual(next);
  await again.save(next, doc.draft);
  await expect((await createEditorService(root)).read(doc.id, file.path)).rejects.toMatchObject({ code: 'not_found' });
});

/** Контейнер MP4 с дорожкой: `soun` — звук, `vide` — видео. */
const mp4 = (brand: string, track: string) => Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from(`ftyp${brand}\0\0\0\0isom`),
  Buffer.from([0, 0, 0, 8]), Buffer.from(`moov\0\0\0\x20hdlr\0\0\0\0\0\0\0\0${track}`), Buffer.from([0, 0, 0, 8]), Buffer.from('mdat')]);

it('звук и видео в MP4 различаются по дорожкам, а не по бренду', async () => {
  const { id } = await service.create();
  expect((await service.upload(id, mp4('isom', 'soun'))).path).toMatch(/^Audio\/.+\.m4a$/);
  expect((await service.upload(id, mp4('isom', 'vide'))).path).toMatch(/^Video\/.+\.mp4$/);
});

it('при импорте сохраняет хвосты JPEG и PNG и различает неподдерживаемое и отсутствующее медиа', async () => {
  const jpg = Buffer.from('ffd8ffe000074a46494600ffd900010203', 'hex');
  const image = Buffer.concat([png, Buffer.from('tail')]);
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([26, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(18)]);
  const gif = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1');
  const avif = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypavif\0\0\0\0mif1'), Buffer.from([0, 0, 0, 8]), Buffer.from('mdat')]);
  const m4a = mp4('M4A ', 'soun');
  const items = ['a.jpg', 'b.png', 'c.bmp', 'd.jpg', 'e.webp', 'f.gif', 'g.avif'].map((name) =>
    `<item type="image" isRef="True">${name}</item>`).join('') + '<item type="audio" isRef="True">h.m4a</item>';
  const bytes = buildSiq({
    contentXml: `<package version="5" name="А"><rounds><round name="Р"><themes>
      <theme name="Т"><questions><question price="1"><params><param name="question" type="content">${items}</param></params>
      <right><answer>О</answer></right></question></questions></theme></themes></round></rounds></package>`,
    files: { 'Images/a.jpg': jpg, 'Images/b.png': image, 'Images/c.bmp': 'BM\0\0\0\0', 'Images/e.webp': webp,
      'Images/f.gif': gif, 'Images/g.avif': avif, 'Audio/h.m4a': m4a },
  });
  const preview = await service.preview(bytes);
  expect(preview.report.warnings).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: 'unsupported_media', params: expect.objectContaining({ file: 'c.bmp' }), location: { round: 'Р', theme: 'Т', question: 1 } }),
    expect.objectContaining({ code: 'missing_media', params: expect.objectContaining({ file: 'd.jpg' }) }),
  ]));
  expect(preview.report.warnings.filter((w) => w.code === 'unsupported_media')).toHaveLength(1);
  const doc = (await service.confirm(preview.importId, true))!;
  const files = (await service.snapshot(doc)).media;
  expect(files.map((item) => item.data)).toEqual(expect.arrayContaining([jpg, image, webp, gif, avif, m4a]));
  expect(files.map((item) => item.path.slice(item.path.lastIndexOf('.'))).sort())
    .toEqual(['.avif', '.gif', '.jpg', '.m4a', '.png', '.webp']);
  await expect(service.upload(doc.id, png.subarray(0, -5))).rejects.toMatchObject({ code: 'unsupported_media' });
});

it('изображения вариантов копируются с вопросом, неподдерживаемое становится пустым вариантом', async () => {
  const option = (label: string, file: string) => `<param name="${label}" type="content"><item type="image" isRef="True">${file}</item></param>`;
  const preview = await service.preview(buildSiq({
    contentXml: `<package version="5" name="А"><rounds><round name="Р"><themes><theme name="Т"><questions><question price="1">
      <params><param name="question" type="content"><item>Кто?</item></param><param name="answerType">select</param>
      <param name="answerOptions" type="group">${option('A', 'a.png')}${option('B', 'b.bmp')}</param></params>
      <right><answer>A</answer></right></question></questions></theme></themes></round></rounds></package>`,
    files: { 'Images/a.png': png, 'Images/b.bmp': 'BM\0\0\0\0' },
  }));
  const doc = (await service.confirm(preview.importId, true))!;
  const options = doc.draft.rounds[0]!.themes[0]!.questions[0]!.options!;
  expect(options).toMatchObject([{ item: { kind: 'image', src: doc.media[0]!.path } }, { item: { kind: 'text', text: '' } }]);
  await expect(service.snapshot(doc)).rejects.toMatchObject({ code: 'draft_invalid', issues: [{ code: 'invalid_options' }] });
  options[1]!.item = { ...options[0]!.item };
  const saved = await service.save(doc, doc.draft);
  expect((await service.snapshot(saved)).media).toHaveLength(1);
});
