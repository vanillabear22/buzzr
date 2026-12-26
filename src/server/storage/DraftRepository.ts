import { randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { editor, type DraftAttachment, type DraftDocument } from '../../shared/protocol/editor.ts';
import { MediaPath } from '../../shared/pack/schema.ts';

// Вложение подтверждается клиенту до автосохранения полей вопроса.
// Незавершённые загрузки переживают перезапуск, но не попадают в игровой снимок.
const storedDraft = editor.document.extend({ pending: editor.upload.array().default([]) });

export class DraftRepository {
  constructor(private readonly root: string) {}

  private folder(id: string) {
    return join(this.root, editor.params.parse({ id }).id);
  }

  private async directories() {
    await mkdir(this.root, { recursive: true });
    const files = await readdir(this.root, { withFileTypes: true });
    return files.filter((f) => f.isDirectory() && editor.params.safeParse({ id: f.name }).success);
  }

  /** Все читаемые черновики, новые первыми. */
  async list() {
    const docs: DraftDocument[] = [];
    for (const dir of await this.directories()) {
      const doc = await this.get(dir.name).catch(() => null);
      if (doc) docs.push(doc);
    }
    return docs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<DraftDocument | null> {
    const doc = await this.stored(id);
    return doc && editor.document.parse(doc);
  }

  private async stored(id: string) {
    try {
      const raw = await readFile(join(this.folder(id), 'draft.json'), 'utf8');
      const doc = storedDraft.parse(JSON.parse(raw));
      if (doc.id !== id) throw new Error('draft id mismatch');
      return doc;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async create(id: string) {
    await mkdir(this.root, { recursive: true });
    await mkdir(this.folder(id));
  }

  async save(doc: DraftDocument, pending: DraftAttachment[] = []) {
    const dir = this.folder(doc.id);
    const data = JSON.stringify(storedDraft.parse({ ...doc, pending }));
    const temp = join(dir, randomBytes(16).toString('hex') + '.tmp');
    try {
      await writeFile(temp, data, { flag: 'wx' });
      await rename(temp, join(dir, 'draft.json'));
    } finally {
      await rm(temp, { force: true });
    }
  }

  async remove(id: string) {
    await rm(this.folder(id), { recursive: true, force: true });
  }

  async put(id: string, path: string, bytes: Uint8Array) {
    const [folder, name] = MediaPath.parse(path).split('/');
    const dir = join(this.folder(id), folder!);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name!), bytes, { flag: 'wx' });
  }

  read(id: string, path: string) {
    return readFile(join(this.folder(id), MediaPath.parse(path)));
  }

  /** Уборка до приёма запросов. Не трогаем незнакомые версии документов. */
  async init() {
    const recovered = new Map<string, DraftAttachment[]>();
    for (const dir of await this.directories()) {
      const id = dir.name;
      const doc = await this.stored(id).catch(() => undefined);
      if (doc === undefined) continue;
      const files = await readdir(this.folder(id), { withFileTypes: true });
      const used = new Set(doc?.media.map((m) => m.path));
      if (doc?.pending.length) {
        recovered.set(id, doc.pending);
        for (const file of doc.pending) used.add(file.path);
      }
      for (const file of files) {
        if (file.isFile() && /^[a-f0-9]{32}\.tmp$/.test(file.name)) {
          await rm(join(this.folder(id), file.name));
        }
        if (!file.isDirectory() || !['Images', 'Audio', 'Video'].includes(file.name)) continue;
        for (const name of await readdir(join(this.folder(id), file.name))) {
          const path = file.name + '/' + name;
          if (!used.has(path) && /^[a-f0-9]{32}\.(jpg|png|webp|gif|avif|mp3|m4a|mp4)$/.test(name)) {
            await rm(join(this.folder(id), path), { force: true });
          }
        }
      }
    }
    return recovered;
  }
}
