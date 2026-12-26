import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GameId, GameRecord, gameSummary, type GameSummary } from '../../shared/game/index.ts';

/** Сколько законченных партий хранит история (packs, «История партий»). */
const HISTORY_LIMIT = 200;

/** История: по файлу `<id>.json` на законченную партию. Старые записи пакетов в родительской папке не трогаются. */
export class GameHistoryRepository {
  private pending = Promise.resolve();

  constructor(
    private readonly root: string,
    private readonly logger: { warn(obj: object, msg: string): void } = { warn: () => {} },
    private readonly limit = HISTORY_LIMIT,
  ) {}

  private ordered<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.pending.then(operation);
    this.pending = result.then(() => {}, () => {});
    return result;
  }

  private path(id: string): string {
    return join(this.root, `${GameId.parse(id)}.json`);
  }

  /** Пишет итоги партии; лимит проверяется только для новой партии, а не на каждую оценку. */
  save(record: GameRecord): Promise<void> {
    return this.ordered(async () => {
      const target = this.path(record.id);
      const fresh = !(await stat(target).then(() => true, () => false));
      await mkdir(this.root, { recursive: true });
      await this.writeAtomic(target, JSON.stringify(GameRecord.parse(record)));
      if (!fresh) return;
      for (const old of (await this.records()).slice(this.limit)) await rm(this.path(old.id), { force: true });
    });
  }

  /** Партии без лога ответов, новые первыми. */
  list(): Promise<GameSummary[]> {
    return this.ordered(async () => (await this.records()).map(gameSummary));
  }

  /** Партия с логом ответов; `null` — файла нет или он битый. */
  get(id: string): Promise<GameRecord | null> {
    return this.ordered(() => this.read(id));
  }

  remove(id: string): Promise<void> {
    return this.ordered(() => rm(this.path(id), { force: true }));
  }

  clear(): Promise<void> {
    return this.ordered(async () => {
      for (const id of await this.ids()) await rm(this.path(id), { force: true });
    });
  }

  private async records(): Promise<GameRecord[]> {
    const records: GameRecord[] = [];
    for (const id of await this.ids()) {
      const record = await this.read(id);
      // битый файл не прячет остальные
      if (record) records.push(record);
      else this.logger.warn({ id }, 'game history entry skipped');
    }
    return records.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  private async read(id: string): Promise<GameRecord | null> {
    const path = this.path(id);
    const record = await readFile(path, 'utf8')
      .then((text) => GameRecord.safeParse(JSON.parse(text)))
      .catch(() => null);
    return record?.success && record.data.id === id ? record.data : null;
  }

  private async ids(): Promise<string[]> {
    let files: string[];
    try {
      files = await readdir(this.root);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    return files.flatMap((file) => {
      const id = file.slice(0, -5);
      return file.endsWith('.json') && GameId.safeParse(id).success ? [id] : [];
    });
  }

  private async writeAtomic(target: string, data: string): Promise<void> {
    const temp = join(this.root, randomUUID() + '.tmp');
    try {
      await writeFile(temp, data);
      await rename(temp, target);
    } finally {
      await rm(temp, { force: true });
    }
  }
}
