import { appendFile, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

/** Один вызов модели. Ключа здесь нет: он только в заголовке запроса. */
export interface AiCall {
  at: number;
  /** Id партии. */
  game: string;
  purpose: 'judge' | 'host';
  model: string;
  messages: unknown;
  response: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Только если её прислал сервис. */
  cost?: number;
  ms: number;
  /** `ok`, `cancelled` или код ошибки. */
  outcome: string;
}

const KEEP_DAYS = 30;
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.jsonl$/;
const dayFile = (at: number) => `${new Date(at).toISOString().slice(0, 10)}.jsonl`;

/** Журнал вызовов: `<root>/ГГГГ-ММ-ДД.jsonl`, строка на вызов. Игра записи не ждёт, ошибки — в лог. */
export class AiLog {
  private pending = Promise.resolve();

  constructor(
    private readonly root: string,
    private readonly logger: { error(obj: object, msg: string): void },
  ) {}

  write({ at, ...call }: AiCall): void {
    const line = `${JSON.stringify({ time: new Date(at).toISOString(), ...call })}\n`;
    this.enqueue(async () => {
      await mkdir(this.root, { recursive: true, mode: 0o700 });
      await appendFile(join(this.root, dayFile(at)), line, { mode: 0o600 });
    });
  }

  /** При запуске сервера: записи старше 30 дней. */
  removeOld(now: number): void {
    const oldest = dayFile(now - KEEP_DAYS * 86_400_000);
    this.enqueue(async () => {
      await mkdir(this.root, { recursive: true, mode: 0o700 });
      for (const file of await readdir(this.root)) {
        if (DAY_FILE.test(file) && file < oldest) await rm(join(this.root, file), { force: true });
      }
    });
  }

  /** Дождаться записи (тесты, остановка сервера). */
  flush(): Promise<void> {
    return this.pending;
  }

  private enqueue(operation: () => Promise<void>): void {
    this.pending = this.pending.then(operation).catch((error: unknown) => {
      this.logger.error({ err: error }, 'ai log write failed');
    });
  }
}
