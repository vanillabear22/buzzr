import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HistoryId, PackHistoryEntry, type PackSummary } from '../../shared/protocol/index.ts';

/** Сколько сыгранных пакетов хранит история (packs, И7). */
const HISTORY_LIMIT = 20;

/**
 * `<id>.siq` — исходный файл пакета с момента импорта (единственная копия, packs И8); `<id>.json` — запись
 * сыгранного пакета. `.siq` без `.json` — пакет импортирован, но не сыгран. `inUse` — id пакетов в комнатах:
 * их `.siq` не удаляется, пока пакет в комнате.
 */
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

  private path(id: string, ext: 'siq' | 'json'): string {
    return join(this.root, `${HistoryId.parse(id)}.${ext}`);
  }

  /** Кладёт исходный `.siq`, если его ещё нет. */
  store(id: string, bytes: Uint8Array): Promise<void> {
    return this.ordered(async () => {
      if (await exists(this.path(id, 'siq'))) return;
      await mkdir(this.root, { recursive: true });
      await this.writeAtomic(this.path(id, 'siq'), bytes);
    });
  }

  has(id: string): Promise<boolean> {
    return this.ordered(() => exists(this.path(id, 'siq')));
  }

  /** Запись сыгранного пакета; `.siq` уже лежит с импорта. Лишние старые записи удаляются. */
  record(summary: PackSummary, at: number, inUse: ReadonlySet<string>): Promise<void> {
    return this.ordered(async () => {
      const { id } = summary;
      const entry = PackHistoryEntry.parse({
        ...summary, sizeBytes: (await stat(this.path(id, 'siq'))).size, lastPlayedAt: new Date(at).toISOString(),
      });
      await this.writeAtomic(this.path(id, 'json'), JSON.stringify(entry));
      const stale = (await this.entries()).slice(HISTORY_LIMIT);
      for (const old of stale) await this.drop(old.id, inUse);
    });
  }

  list(): Promise<PackHistoryEntry[]> {
    return this.ordered(() => this.entries());
  }

  read(id: string): Promise<Uint8Array> {
    return this.ordered(() => readFile(this.path(id, 'siq')));
  }

  remove(id: string, inUse: ReadonlySet<string>): Promise<void> {
    return this.ordered(() => this.drop(id, inUse));
  }

  clear(inUse: ReadonlySet<string>): Promise<void> {
    return this.ordered(async () => {
      for (const file of await this.files()) {
        const match = /^([a-f0-9]{64})\.json$/.exec(file);
        if (match?.[1]) await this.drop(match[1], inUse);
      }
    });
  }

  /** Удаляет `.siq` несыгранного пакета (без `.json`): пакет больше не нужен ни одной комнате. */
  dropUnplayed(id: string): Promise<void> {
    return this.ordered(async () => {
      if (!(await exists(this.path(id, 'json')))) await rm(this.path(id, 'siq'), { force: true });
    });
  }

  /** При старте: `.siq` без `.json`, не нужные восстановленным комнатам (`keep`). */
  pruneUnplayed(keep: ReadonlySet<string>): Promise<void> {
    return this.ordered(async () => {
      const files = new Set(await this.files());
      for (const file of files) {
        const id = file.slice(0, -4);
        if (file.endsWith('.siq') && HistoryId.safeParse(id).success && !files.has(id + '.json') && !keep.has(id)) {
          await rm(join(this.root, file), { force: true });
        }
      }
    });
  }

  private async drop(id: string, inUse: ReadonlySet<string>): Promise<void> {
    await rm(this.path(id, 'json'), { force: true });
    if (!inUse.has(id)) await rm(this.path(id, 'siq'), { force: true });
  }

  /** Записи с `.json` и `.siq`, от последней сыгранной. */
  private async entries(): Promise<PackHistoryEntry[]> {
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

async function exists(path: string): Promise<boolean> {
  return stat(path).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
}
