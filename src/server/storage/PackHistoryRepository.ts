import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HistoryId, PackHistoryEntry, type PackSummary } from '../../shared/protocol/index.ts';

/** В истории хранится исходный SIQ со всеми медиа. Рабочая копия комнаты живёт отдельно. */
export class PackHistoryRepository {
  private pending = Promise.resolve();

  constructor(
    private readonly root: string,
    private readonly logger: { warn(obj: object, msg: string): void } = { warn: () => {} },
  ) {}

  private ordered<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.pending.then(operation);
    this.pending = result.then(() => {}, () => {});
    return result;
  }

  record(summary: PackSummary, source: string, at: number): Promise<void> {
    return this.ordered(async () => {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(source)) hash.update(chunk);
      const id = hash.digest('hex');
      await mkdir(this.root, { recursive: true });
      const archive = join(this.root, id + '.siq');
      const temp = join(this.root, randomUUID() + '.tmp');
      try {
        const existing = await stat(archive).catch((e: NodeJS.ErrnoException) => {
          if (e.code !== 'ENOENT') throw e;
          return null;
        });
        if (!existing) {
          await copyFile(source, temp);
          await rename(temp, archive);
        }
        const entry = PackHistoryEntry.parse({
          ...summary, id, sizeBytes: (await stat(archive)).size, lastPlayedAt: new Date(at).toISOString(),
        });
        await writeFile(temp, JSON.stringify(entry));
        await rename(temp, join(this.root, id + '.json'));
      } finally {
        await rm(temp, { force: true });
      }
    });
  }

  private async files() {
    try {
      return await readdir(this.root);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  list(): Promise<PackHistoryEntry[]> {
    return this.ordered(async () => {
      const entries: PackHistoryEntry[] = [];
      const files = new Set(await this.files());
      for (const file of files) {
        const id = file.slice(0, -5);
        if (!file.endsWith('.json') || !HistoryId.safeParse(id).success || !files.has(id + '.siq')) continue;
        const entry = await readFile(join(this.root, file), 'utf8')
          .then((text) => PackHistoryEntry.safeParse(JSON.parse(text)))
          .catch(() => null);
        // битая запись не прячет остальные
        if (entry?.success && entry.data.id === id) entries.push(entry.data);
        else this.logger.warn({ id }, 'pack history entry skipped');
      }
      return entries.sort((a, b) => b.lastPlayedAt.localeCompare(a.lastPlayedAt));
    });
  }

  read(id: string): Promise<Uint8Array> {
    return this.ordered(() => readFile(join(this.root, HistoryId.parse(id) + '.siq')));
  }

  remove(id: string): Promise<void> {
    return this.ordered(async () => {
      const base = join(this.root, HistoryId.parse(id));
      await rm(base + '.siq', { force: true });
      await rm(base + '.json', { force: true });
    });
  }

  clear(): Promise<void> {
    return this.ordered(async () => {
      for (const file of await this.files()) {
        if (/^[a-f0-9]{64}\.(siq|json)$/.test(file)) await rm(join(this.root, file), { force: true });
      }
    });
  }
}
