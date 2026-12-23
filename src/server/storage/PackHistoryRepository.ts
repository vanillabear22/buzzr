import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HistoryId, PackHistoryEntry, type PackSummary } from '../../shared/protocol/index.ts';

/** Сколько сыгранных пакетов хранит история (packs, И7). */
const HISTORY_LIMIT = 20;

/** История хранит только сводки сыгранных пакетов. */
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

  private path(id: string): string {
    return join(this.root, `${HistoryId.parse(id)}.json`);
  }

  record(summary: PackSummary, at: number): Promise<void> {
    return this.ordered(async () => {
      const { id } = summary;
      await mkdir(this.root, { recursive: true });
      const entry = PackHistoryEntry.parse({
        ...summary, lastPlayedAt: new Date(at).toISOString(),
      });
      await this.writeAtomic(this.path(id), JSON.stringify(entry));
      const stale = (await this.entries()).slice(HISTORY_LIMIT);
      for (const old of stale) await rm(this.path(old.id), { force: true });
    });
  }

  list(): Promise<PackHistoryEntry[]> {
    return this.ordered(() => this.entries());
  }

  remove(id: string): Promise<void> {
    return this.ordered(() => rm(this.path(id), { force: true }));
  }

  clear(): Promise<void> {
    return this.ordered(async () => {
      for (const file of await this.files()) {
        if (/^[a-f0-9]{64}\.json$/.test(file)) await rm(join(this.root, file), { force: true });
      }
    });
  }

  private async entries(): Promise<PackHistoryEntry[]> {
    const entries: PackHistoryEntry[] = [];
    const files = await this.files();
    for (const file of files) {
      const id = file.slice(0, -5);
      if (!file.endsWith('.json') || !HistoryId.safeParse(id).success) continue;
      const entry = await readFile(join(this.root, file), 'utf8')
        .then((text) => PackHistoryEntry.safeParse(JSON.parse(text)))
        .catch(() => null);
      // битая запись не прячет остальные
      if (entry?.success && entry.data.id === id) entries.push(entry.data);
      else this.logger.warn({ id }, 'pack history entry skipped');
    }
    return entries.sort((a, b) => b.lastPlayedAt.localeCompare(a.lastPlayedAt));
  }

  private async writeAtomic(target: string, data: Uint8Array | string): Promise<void> {
    const temp = join(this.root, randomUUID() + '.tmp');
    try {
      await writeFile(temp, data);
      await rename(temp, target);
    } finally {
      await rm(temp, { force: true });
    }
  }

  private async files() {
    try {
      return await readdir(this.root);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }
}
