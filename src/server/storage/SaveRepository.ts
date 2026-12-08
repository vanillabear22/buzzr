import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { ParticipantId, RoomCode, State } from '../../shared/game/index.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Формат файла `data/saves/<code>.json`: состояние и секреты комнаты. */
const RoomSaveSchema = z.object({
  state: State,
  hostToken: z.string().min(1).max(128),
  playerTokens: z.record(z.string().min(1).max(128), ParticipantId),
});

/** Состояние комнаты и секреты (token → playerId), которые клиентам не уходят. */
export type RoomSave = z.infer<typeof RoomSaveSchema>;

export interface SavedRooms {
  active: RoomSave[];
  expiredPackIds: string[];
}

export interface SaveRepositoryOptions {
  now?: () => number;
  /** Сохранения старше пропускаются при загрузке. */
  maxAgeMs?: number;
}

/** Автосохранения комнат в `<dataDir>/saves/<code>.json`. Секреты лежат на диске машины ведущего. */
/** Структурно реализует `SaveStore` из services/ports.ts (storage не импортирует services). */
export class SaveRepository {
  private readonly dir: string;
  private readonly now: () => number;
  private readonly maxAgeMs: number;

  constructor(dataDir: string, options: SaveRepositoryOptions = {}) {
    this.dir = path.join(dataDir, 'saves');
    this.now = options.now ?? Date.now;
    this.maxAgeMs = options.maxAgeMs ?? DAY_MS;
  }

  async save(code: RoomCode, data: RoomSave): Promise<void> {
    const file = this.fileFor(code);
    const tmp = `${file}.${process.pid}.tmp`;
    await mkdir(this.dir, { recursive: true });
    await writeFile(tmp, JSON.stringify(data), 'utf8');
    await rename(tmp, file);
  }

  async loadAll(): Promise<SavedRooms> {
    const active: RoomSave[] = [];
    const expiredPackIds = new Set<string>();
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch (error) {
      if (isNotFound(error)) return { active, expiredPackIds: [] };
      throw error;
    }
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const save = await this.readFile(path.join(this.dir, name), name.slice(0, -'.json'.length));
      if (!save) continue;
      if (!save.expired) active.push(save.data);
      else if (save.data.state.pack) expiredPackIds.add(save.data.state.pack.id);
    }
    return { active, expiredPackIds: [...expiredPackIds] };
  }

  async remove(code: RoomCode): Promise<void> {
    await rm(this.fileFor(code), { force: true });
  }

  /** Код проходит `RoomCode`, поэтому в путь не попадает ничего, кроме заглавных букв. */
  private fileFor(code: RoomCode): string {
    return path.join(this.dir, `${RoomCode.parse(code)}.json`);
  }

  private async readFile(file: string, expectedCode: string): Promise<{ data: RoomSave; expired: boolean } | null> {
    try {
      const { mtimeMs } = await stat(file);
      const parsed = RoomSaveSchema.safeParse(JSON.parse(await readFile(file, 'utf8')));
      if (!parsed.success || parsed.data.state.code !== expectedCode) return null;
      return { data: parsed.data, expired: this.now() - mtimeMs > this.maxAgeMs };
    } catch {
      return null;
    }
  }
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}
