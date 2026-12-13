import { randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { RoomCode, State } from '../../shared/game/index.ts';

/** Комната на диске: состояние игры, токены и выбранный адрес. Переживает перезапуск сервера. */
export const SavedRoom = z.object({
  state: State,
  hostToken: z.string().min(1),
  /** [token, playerId]. */
  playerTokens: z.array(z.tuple([z.string().min(1), z.string().min(1)])),
  selected: z.string(),
  screenKey: z.string().min(1),
  savedAt: z.number(),
});
export type SavedRoom = z.infer<typeof SavedRoom>;

interface Logger {
  error(obj: object, msg: string): void;
}

/**
 * `<root>/<code>.json`, запись атомарная (временный файл + переименование) и только для владельца.
 * Записи одной комнаты идут по очереди; пока одна пишется, копятся только самые свежие данные.
 */
export class RoomRepository {
  /** Что записать следующим: данные или `null` — удалить файл. */
  private readonly pending = new Map<string, SavedRoom | null>();
  private readonly running = new Map<string, Promise<void>>();

  constructor(
    private readonly root: string,
    private readonly logger: Logger,
  ) {}

  /** Не ждёт записи: рассылка не задерживается, ошибка — только в лог. */
  save(room: SavedRoom): void {
    this.schedule(room.state.code, room);
  }

  remove(code: string): void {
    this.schedule(code, null);
  }

  /** Дождаться всех записей (тесты, остановка сервера). */
  async flush(): Promise<void> {
    while (this.running.size > 0) await Promise.all(this.running.values());
  }

  /** Все сохранённые комнаты; файл, не прошедший схему, переносится в `broken/`. */
  async loadAll(): Promise<SavedRoom[]> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const rooms: SavedRoom[] = [];
    for (const file of await readdir(this.root)) {
      const code = file.slice(0, -'.json'.length);
      if (!file.endsWith('.json')) continue;
      const parsed = await readFile(join(this.root, file), 'utf8')
        .then((text) => SavedRoom.safeParse(JSON.parse(text)))
        .catch(() => null);
      if (parsed?.success && parsed.data.state.code === code) rooms.push(parsed.data);
      else await this.quarantine(code);
    }
    return rooms;
  }

  /** Комнату нельзя восстановить: файл — в `broken/`, код — в лог. */
  async quarantine(code: string): Promise<void> {
    this.logger.error({ code }, 'saved room not restored');
    await mkdir(join(this.root, 'broken'), { recursive: true, mode: 0o700 });
    await rename(join(this.root, `${code}.json`), join(this.root, 'broken', `${code}.json`));
  }

  private schedule(code: string, value: SavedRoom | null): void {
    if (!RoomCode.safeParse(code).success) return;
    this.pending.set(code, value);
    if (!this.running.has(code)) this.running.set(code, this.drain(code));
  }

  private async drain(code: string): Promise<void> {
    try {
      while (this.pending.has(code)) {
        const value = this.pending.get(code) ?? null;
        this.pending.delete(code);
        try {
          await (value === null ? rm(this.file(code), { force: true }) : this.write(code, value));
        } catch (error) {
          this.logger.error({ err: error, code }, 'room save failed');
        }
      }
    } finally {
      this.running.delete(code);
    }
  }

  private async write(code: string, room: SavedRoom): Promise<void> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const temp = join(this.root, `.${code}-${randomBytes(6).toString('hex')}.tmp`);
    try {
      await writeFile(temp, JSON.stringify(room), { mode: 0o600 });
      await rename(temp, this.file(code));
    } finally {
      await rm(temp, { force: true });
    }
  }

  private file(code: string): string {
    return join(this.root, `${code}.json`);
  }
}
