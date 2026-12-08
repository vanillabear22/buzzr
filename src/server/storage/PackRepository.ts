import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PackId, PackSummary } from '../../shared/protocol/index.ts';
import type { ImportReport, MediaFile } from '../../shared/siq/index.ts';

const TMP_PREFIX = '.tmp-';
const SAFE_EXTENSION = /^[a-z0-9]{1,5}$/;

const PENDING_SUMMARY = 'summary.pending';

export interface SavePackInput {
  /** Pack, уже провалидированный схемой; хранится как есть. */
  pack: unknown;
  summary: PackSummary;
  report: ImportReport;
  media: MediaFile[];
  source?: Uint8Array;
}

/** Расширение для имени на диске: только безопасное, в нижнем регистре. */
function safeExtension(src: string): string {
  const name = src.slice(src.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  if (dot < 0) return '';
  const ext = name.slice(dot + 1).toLowerCase();
  return SAFE_EXTENSION.test(ext) ? `.${ext}` : '';
}

/**
 * Распакованные пакеты в `<root>/<id>/`: `pack.json`, `summary.json`, `report.json`,
 * `media.json` (src → имя файла на диске) и `media/<n><.ext>`.
 */
export class PackRepository {
  readonly root: string;
  private ready: Promise<void> | undefined;
  private readonly mediaIndex = new Map<string, Record<string, string>>();

  constructor(root: string) {
    this.root = resolve(root);
  }

  /** Создаёт корень и удаляет недописанные `.tmp-*`. Идемпотентно; остальные методы вызывают его сами. */
  init(): Promise<void> {
    this.ready ??= this.cleanup();
    return this.ready;
  }

  /** Генерирует `PackId`. */
  newId(): string {
    return randomUUID().replaceAll('-', '');
  }

  async save(id: string, input: SavePackInput): Promise<void> {
    await this.init();
    const dir = join(this.root, PackId.parse(id));
    const pending = join(dir, PENDING_SUMMARY);
    await mkdir(dir);
    try {
      await writeFile(pending, JSON.stringify(input.summary));
      if (input.source) await writeFile(join(dir, 'source.siq'), input.source);
      await mkdir(join(dir, 'media'));
      const index: Record<string, string> = {};
      let n = 0;
      for (const file of input.media) {
        n += 1;
        const diskName = `${String(n).padStart(4, '0')}${safeExtension(file.path)}`;
        index[file.path] = diskName;
        await writeFile(join(dir, 'media', diskName), file.data);
      }
      await writeFile(join(dir, 'pack.json'), JSON.stringify(input.pack));
      await writeFile(join(dir, 'report.json'), JSON.stringify(input.report));
      await writeFile(join(dir, 'media.json'), JSON.stringify(index));
      // summary.json публикует пакет в библиотеке. На Windows перенос папки с медиа может дать EPERM.
      await rename(pending, join(dir, 'summary.json'));
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      throw error;
    }
  }

  /** Сводки всех пакетов; папки с повреждённым `summary.json` пропускаются. */
  async list(): Promise<PackSummary[]> {
    await this.init();
    const entries = await readdir(this.root, { withFileTypes: true });
    const result: PackSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(TMP_PREFIX)) continue;
      const summary = await this.readSummary(entry.name);
      if (summary) result.push(summary);
    }
    return result;
  }

  async readSummary(id: string): Promise<PackSummary | null> {
    const raw = await this.readJson(id, 'summary.json');
    const parsed = PackSummary.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }

  /** Сырой `pack.json`; валидирует вызывающий. */
  readPack(id: string): Promise<unknown> {
    return this.readJson(id, 'pack.json');
  }

  readReport(id: string): Promise<unknown> {
    return this.readJson(id, 'report.json');
  }

  /** Папка с медиа и имя файла на диске для `src`; `null`, если такого нет. */
  async resolveMedia(id: string, src: string): Promise<{ filePath: string; root: string } | null> {
    if (!PackId.safeParse(id).success) return null;
    let index = this.mediaIndex.get(id);
    if (!index) {
      if (!(await this.readSummary(id))) return null;
      const raw = await this.readJson(id, 'media.json');
      if (typeof raw !== 'object' || raw === null) return null;
      index = raw as Record<string, string>;
      this.mediaIndex.set(id, index);
    }
    const filePath = Object.hasOwn(index, src) ? index[src] : undefined;
    if (filePath === undefined) return null;
    return { filePath, root: join(this.root, id, 'media') };
  }

  /** `true`, если пакет существовал. */
  async remove(id: string): Promise<boolean> {
    if (!PackId.safeParse(id).success) return false;
    await this.init();
    const dir = join(this.root, id);
    const exists = await stat(dir).then(
      (s) => s.isDirectory(),
      () => false,
    );
    if (!exists) return false;
    this.mediaIndex.delete(id);
    await rm(dir, { recursive: true, force: true });
    return true;
  }

  private async readJson(id: string, name: string): Promise<unknown> {
    if (!PackId.safeParse(id).success) return null;
    await this.init();
    try {
      return JSON.parse(await readFile(join(this.root, id, name), 'utf8')) as unknown;
    } catch {
      return null;
    }
  }

  private async cleanup(): Promise<void> {
    await mkdir(this.root, { recursive: true });
    for (const entry of await readdir(this.root, { withFileTypes: true })) {
      const dir = join(this.root, entry.name);
      if (entry.name.startsWith(TMP_PREFIX)) {
        await rm(dir, { recursive: true, force: true });
        continue;
      }
      if (!entry.isDirectory() || !PackId.safeParse(entry.name).success) continue;
      const files = await readdir(dir);
      if (files.includes(PENDING_SUMMARY) && !files.includes('summary.json')) {
        await rm(dir, { recursive: true, force: true });
      }
    }
  }
}
