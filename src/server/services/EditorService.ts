import { randomBytes } from 'node:crypto';
import { createEmptyDraft, preparePack, type PackDraft } from '../../shared/pack/draft.ts';
import { packMediaPaths, questionItems } from '../../shared/pack/index.ts';
import { editor, type DraftAttachment, type DraftDocument, type DraftVersion, type EditorFailure } from '../../shared/protocol/editor.ts';
import { MAX_UPLOAD_BYTES } from '../../shared/protocol/index.ts';
import { draftFromImport } from '../../shared/siq/draft.ts';
import { SiqExportError } from '../../shared/siq/export.ts';
import type { ImportWarning, MediaFile } from '../../shared/siq/index.ts';
import { DraftRepository } from '../storage/DraftRepository.ts';
import { exportInWorker, importInWorker } from './PackService.ts';

const id = () => randomBytes(16).toString('hex');
const maxTotal = 1024 ** 3;
export class EditorError extends Error {
  constructor(readonly code: EditorFailure['code'], readonly issues?: EditorFailure['issues']) {
    super(code);
  }
}

// Камеры и редакторы могут оставлять данные после последнего блока изображения.
const PNG_END = Buffer.from('0000000049454e44ae426082', 'hex');
const JPEG_END = Buffer.from('ffd9', 'hex');

/** Есть ли в контейнере MP4 видеодорожка: блок `hdlr` с типом `vide`. */
function hasVideoTrack(b: Buffer) {
  for (let at = b.indexOf('hdlr'); at !== -1; at = b.indexOf('hdlr', at + 4)) {
    if (b.toString('ascii', at + 12, at + 16) === 'vide') return true;
  }
  return false;
}

function detect(data: Uint8Array) {
  const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (b.length > 32 && b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    && b.toString('ascii', 12, 16) === 'IHDR' && b.includes(PNG_END, 33)) {
    return ['Images', 'png', 'image/png'] as const;
  }
  if (b.length > 10 && b.readUInt16BE() === 0xffd8 && b[2] === 255 && b.includes(JPEG_END, 3)) {
    return ['Images', 'jpg', 'image/jpeg'] as const;
  }
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
    && b.readUInt32LE(4) + 8 <= b.length) return ['Images', 'webp', 'image/webp'] as const;
  if (b.length > 13 && /^GIF8[79]a$/.test(b.toString('ascii', 0, 6)) && b.includes(0x3b, 13)) {
    return ['Images', 'gif', 'image/gif'] as const;
  }
  if (b.length > 16 && b.toString('ascii', 4, 8) === 'ftyp' && b.readUInt32BE() <= b.length && b.includes('mdat')) {
    // AVIF узнаём по мажорному бренду, а звук от видео отличаем по дорожкам: у M4A бренд бывает и `isom`, и `dash`.
    const brand = b.toString('ascii', 8, 12);
    if (brand === 'avif' || brand === 'avis') return ['Images', 'avif', 'image/avif'] as const;
    if (b.includes('moov')) {
      return hasVideoTrack(b) ? ['Video', 'mp4', 'video/mp4'] as const : ['Audio', 'm4a', 'audio/mp4'] as const;
    }
  }
  let offset = 0;
  if (b.length >= 10 && b.toString('ascii', 0, 3) === 'ID3') {
    offset = 10 + b[6]! * 2097152 + b[7]! * 16384 + b[8]! * 128 + b[9]!;
  }
  if (b.length > offset + 4 && (b.readUInt16BE(offset) & 0xffe6) === 0xffe2) {
    return ['Audio', 'mp3', 'audio/mpeg'] as const;
  }
  throw new EditorError('unsupported_media');
}

function document(key: string, revision: number, draft: PackDraft, media: DraftAttachment[]): DraftDocument {
  const questions = draft.rounds.flatMap((r) => r.themes).reduce((n, t) => n + t.questions.length, 0);
  for (const r of draft.rounds) {
    for (const node of [r, ...r.themes, ...r.themes.flatMap((t) => t.questions)]) {
      if (node.id.startsWith('tmp-')) node.id = id();
    }
  }
  const doc = { id: key, revision, updatedAt: new Date().toISOString(), name: draft.name, questions, draft, media };
  const size = Buffer.byteLength(JSON.stringify(doc));
  if (size > 8 * 1024 ** 2 || media.reduce((n, m) => n + m.size, size) > maxTotal) throw new EditorError('too_large');
  return doc;
}

export class EditorService {
  private readonly locks = new Map<string, Promise<void>>();
  // Только для копирования из устаревшей вкладки до перезапуска.
  private readonly detached = new Map<string, DraftAttachment[]>();
  private pending?: { key: string; source: Awaited<ReturnType<typeof importInWorker>>; expires: number };
  private processing = false;

  constructor(
    private readonly repo: DraftRepository,
    private readonly uploads = new Map<string, DraftAttachment[]>(),
  ) {}

  private async ordered<T>(key: string, fn: () => Promise<T>) {
    const current = (this.locks.get(key) ?? Promise.resolve()).then(fn);
    const tail = current.then(() => {}, () => {});
    this.locks.set(key, tail);
    try { return await current; }
    finally { if (this.locks.get(key) === tail) this.locks.delete(key); }
  }

  /** Сводки черновиков; `issues` — число ошибок той же проверки, что перед экспортом. */
  async list() {
    const docs = await this.repo.list();
    return editor.library.parse(docs.map((doc) => {
      const result = preparePack(doc.draft, new Set(doc.media.map((m) => m.path)));
      return { ...doc, issues: result.ok ? 0 : result.issues.length };
    }));
  }

  async get(key: string) {
    const doc = await this.repo.get(key);
    if (!doc) throw new EditorError('not_found');
    return doc;
  }

  private async current(v: DraftVersion) {
    const doc = await this.get(v.id);
    if (v.revision !== doc.revision) throw new EditorError('revision_conflict');
    return doc;
  }

  async create(draft = createEmptyDraft(), files: MediaFile[] = []) {
    const key = id();
    await this.repo.create(key);
    try {
      const media: DraftAttachment[] = [];
      const names = new Map<string, string>();
      for (const file of files) {
        const [folder, ext] = detect(file.data);
        if (!file.path.startsWith(folder + '/')) throw new EditorError('unsupported_media');
        const path = folder + '/' + id() + '.' + ext;
        names.set(file.path, path);
        media.push({ path, size: file.data.length });
        await this.repo.put(key, path, file.data);
      }
      if (draft.logo) draft.logo = names.get(draft.logo) ?? draft.logo;
      for (const r of draft.rounds) for (const t of r.themes) for (const q of t.questions) {
        for (const block of questionItems(q)) {
          if (block.kind !== 'text') block.src = names.get(block.src) ?? block.src;
        }
      }
      const doc = document(key, 1, draft, media);
      await this.repo.save(doc);
      return doc;
    } catch (error) {
      await this.repo.remove(key);
      throw error;
    }
  }

  private attachments(doc: DraftDocument) {
    return [...doc.media, ...(this.uploads.get(doc.id) ?? []), ...(this.detached.get(doc.id) ?? [])];
  }

  upload(key: string, bytes: Uint8Array) {
    return this.ordered(key, async () => {
      const doc = await this.get(key);
      if (bytes.length > MAX_UPLOAD_BYTES || this.attachments(doc).reduce((n, a) => n + a.size, bytes.length) > maxTotal) {
        throw new EditorError('too_large');
      }
      const [folder, ext] = detect(bytes);
      const path = folder + '/' + id() + '.' + ext;
      const item = { path, size: bytes.length };
      await this.repo.put(key, path, bytes);
      const pending = [...(this.uploads.get(key) ?? []), item];
      await this.repo.save(doc, pending);
      this.uploads.set(key, pending);
      return item;
    });
  }

  async read(key: string, path: string) {
    const doc = await this.get(key);
    if (!this.attachments(doc).some((m) => m.path === path)) throw new EditorError('not_found');
    const data = await this.repo.read(key, path);
    return { data, mime: detect(data)[2] };
  }

  save(v: DraftVersion, draft: PackDraft, copy = false) {
    return this.ordered(v.id, async () => {
      const doc = copy ? await this.get(v.id) : await this.current(v);
      const used = packMediaPaths(draft);
      const available = this.attachments(doc);
      const media = available.filter((m) => used.has(m.path));
      if (media.length !== used.size) throw new EditorError('invalid_file');
      if (copy) return this.create(draft, await this.files(v.id, media));
      const next = document(v.id, doc.revision + 1, draft, media);
      const pending = (this.uploads.get(v.id) ?? []).filter((m) => !used.has(m.path));
      await this.repo.save(next, pending);
      this.uploads.set(v.id, pending);
      const old = [...doc.media, ...(this.detached.get(v.id) ?? [])];
      this.detached.set(v.id, old.filter((m) => !used.has(m.path)));
      return next;
    });
  }

  remove(v: DraftVersion) {
    return this.ordered(v.id, async () => {
      await this.current(v);
      await this.repo.remove(v.id);
      this.uploads.delete(v.id);
      this.detached.delete(v.id);
    });
  }

  private async files(key: string, media: DraftAttachment[]) {
    const files: MediaFile[] = [];
    for (const m of media) {
      const data = await this.repo.read(key, m.path);
      if (data.length !== m.size) throw new EditorError('invalid_file');
      files.push({ path: m.path, data });
    }
    return files;
  }

  snapshot(v: DraftVersion) {
    return this.ordered(v.id, async () => {
      const doc = await this.current(v);
      const result = preparePack(doc.draft, new Set(doc.media.map((m) => m.path)));
      if (!result.ok) throw new EditorError('draft_invalid', result.issues);
      return { pack: result.pack, media: await this.files(v.id, doc.media) };
    });
  }

  private async exclusive<T>(fn: () => Promise<T>) {
    if (this.processing) throw new EditorError('pack_conflict');
    this.processing = true;
    try { return await fn(); } finally { this.processing = false; }
  }

  preview(bytes: Uint8Array) {
    return this.exclusive(async () => {
      const source = await importInWorker(bytes);
      // Отмечаем пропуски до подтверждения. Остальные вопросы можно редактировать.
      const supported = new Set<string>();
      const dropped = new Map<string, ImportWarning>();
      source.media = source.media.filter((file) => {
        try {
          const [folder] = detect(file.data);
          if (file.path.startsWith(folder + '/')) {
            supported.add(file.path);
            return true;
          }
        } catch (error) {
          if (!(error instanceof EditorError)) throw error;
        }
        const [folder, name] = file.path.split('/');
        dropped.set(file.path, { code: 'unsupported_media', params: { folder: folder!, file: name! } });
        return false;
      });
      if (source.pack.logo && !supported.has(source.pack.logo)) delete source.pack.logo;
      for (const r of source.pack.rounds) for (const t of r.themes) for (const q of t.questions) {
        for (const item of questionItems(q)) {
          const warning = item.kind === 'text' ? undefined : dropped.get(item.src);
          if (warning) warning.location ??= { round: r.name, theme: t.name, question: q.price };
        }
        for (const field of ['content', 'answerContent'] as const) {
          q[field] = q[field].filter((item) => item.kind === 'text' || supported.has(item.src));
        }
        // пустой вариант автор увидит в проверке; удалённый — потерял бы молча
        for (const option of q.options ?? []) {
          if (option.item.kind !== 'text' && !supported.has(option.item.src)) option.item = { kind: 'text', text: '', placement: 'screen' };
        }
      }
      source.report.warnings.push(...dropped.values());
      source.report.stats.media = supported.size;
      const key = id();
      this.pending = { key, source, expires: Date.now() + 300000 };
      setTimeout(() => { if (this.pending?.key === key) this.pending = undefined; }, 300000).unref();
      return editor.previewImport.parse({ importId: key, name: source.pack.name, report: source.report });
    });
  }

  async confirm(key: string, confirm: boolean) {
    const pending = this.pending;
    if (!pending || pending.key !== key || pending.expires < Date.now()) throw new EditorError('not_found');
    this.pending = undefined;
    if (!confirm) return null;
    const { draft, media } = draftFromImport(pending.source, id);
    return this.create(draft, media);
  }

  export(v: DraftVersion) {
    return this.exclusive(async () => {
      const job = await this.snapshot(v);
      try { return await exportInWorker(job); }
      catch (error) {
        if (error instanceof SiqExportError) throw new EditorError(error.code);
        throw error;
      }
    });
  }
}

export async function createEditorService(root: string) {
  const repo = new DraftRepository(root);
  return new EditorService(repo, await repo.init());
}
