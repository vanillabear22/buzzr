import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { mediaUrl } from '../../shared/game/index.ts';
import { Pack } from '../../shared/pack/index.ts';
import { ImportReport, PackId, type PackInfo, type PackSummary } from '../../shared/protocol/index.ts';
import { SiqImportError, type SiqImportErrorCode, type SiqImportResult } from '../../shared/siq/index.ts';
import { PackRepository } from '../storage/PackRepository.ts';
import { PackHistoryRepository } from '../storage/PackHistoryRepository.ts';
import type { PackLibrary } from './ports.ts';

type WorkerReply = { ok: true; result: SiqImportResult } | { ok: false; code: SiqImportErrorCode };

// в dev и тестах Node исполняет .ts сам; в сборке рядом лежит .js
const WORKER_URL = new URL(import.meta.url.endsWith('.ts') ? './siq-worker.ts' : './siq-worker.js', import.meta.url);

/** Разбор `.siq` в отдельном потоке: сервер не замирает на больших пакетах. Падение потока — обычная ошибка (→ `internal`). */
export function importInWorker(bytes: Uint8Array): Promise<SiqImportResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_URL, { workerData: bytes });
    worker.once('message', (reply: WorkerReply) => {
      if (reply.ok) resolve(reply.result);
      else reject(new SiqImportError(reply.code));
    });
    worker.once('error', reject);
    worker.once('exit', (code) => reject(new Error(`siq worker exited with code ${code}`)));
  });
}

export class PackService implements PackLibrary {
  private readonly archiving = new Map<string, Promise<void>>();

  constructor(
    private readonly repo: PackRepository,
    readonly history = new PackHistoryRepository(join(repo.root, '..', 'history')),
    private readonly parse: (bytes: Uint8Array) => Promise<SiqImportResult> = importInWorker,
  ) {}

  async recordPlayed(summary: PackSummary, at: number): Promise<void> {
    const writing = this.history.record(summary, join(this.repo.root, PackId.parse(summary.id), 'source.siq'), at);
    this.archiving.set(summary.id, writing);
    try {
      await writing;
    } finally {
      if (this.archiving.get(summary.id) === writing) this.archiving.delete(summary.id);
    }
  }

  /**
   * Подготавливает хранилище при старте: удаляет недописанные загрузки и пакеты, на которые не ссылается
   * ни одна восстановленная комната (`keep`). История не затрагивается.
   */
  async init(keep: ReadonlySet<string> = new Set()): Promise<void> {
    await this.repo.init();
    for (const summary of await this.repo.list()) {
      if (!keep.has(summary.id)) await this.repo.remove(summary.id);
    }
  }

  async get(id: string): Promise<{ summary: PackSummary; pack: Pack } | null> {
    if (!PackId.safeParse(id).success) return null;
    const summary = await this.repo.readSummary(id);
    if (!summary) return null;
    const pack = Pack.safeParse(await this.repo.readPack(id));
    return pack.success ? { summary, pack: pack.data } : null;
  }

  async info(id: string): Promise<PackInfo | null> {
    const stored = await this.get(id);
    if (!stored) return null;
    const { summary, pack } = stored;
    const { authors, tags, comment, date, language, publisher, difficulty, restriction, logo, rounds } = pack;
    const parsed = ImportReport.safeParse(await this.repo.readReport(id));
    const report = parsed.success ? parsed.data : {
      sourceVersion: summary.sourceVersion,
      stats: {
        rounds: summary.rounds,
        themes: rounds.reduce((count, round) => count + round.themes.length, 0),
        questions: summary.questions,
        media: summary.mediaCount,
      },
      warnings: [],
    };

    return {
      summary,
      report,
      authors,
      tags,
      comment,
      date,
      language,
      publisher,
      difficulty,
      restriction,
      ...(logo ? { logoUrl: mediaUrl(id, logo) } : {}),
      rounds: rounds.map(({ themes, ...round }) => ({
        ...round,
        themes: themes.map(({ questions, ...theme }) => ({ ...theme, questions: questions.length })),
      })),
    };
  }

  async remove(id: string): Promise<boolean> {
    if (!PackId.safeParse(id).success) return false;
    await this.archiving.get(id)?.catch(() => {});
    if ((await this.repo.readSummary(id))?.id !== id) return false;
    return this.repo.remove(id);
  }

  /** id пакета — sha256 файла: тот же файл второй раз не разбирается, комнаты делят один пакет. */
  async importSiq(bytes: Uint8Array): Promise<{ summary: PackSummary; report: ImportReport }> {
    const id = createHash('sha256').update(bytes).digest('hex');
    const existing = await this.published(id);
    if (existing) return existing;
    const { pack, media, report } = await this.parse(bytes);
    const packJsonBytes = Buffer.byteLength(JSON.stringify(pack));
    const summary: PackSummary = {
      id,
      name: pack.name,
      rounds: report.stats.rounds,
      questions: report.stats.questions,
      mediaCount: media.length,
      sizeBytes: media.reduce((sum, file) => sum + file.data.byteLength, packJsonBytes),
      importedAt: new Date().toISOString(),
      sourceVersion: report.sourceVersion,
      warnings: report.warnings.length,
    };
    try {
      await this.repo.save(id, { pack, summary, report, media, source: bytes });
    } catch (error) {
      // тот же файл одновременно загрузила другая комната и уже опубликовала
      const raced = await this.published(id);
      if (raced) return raced;
      throw error;
    }
    return { summary, report };
  }

  private async published(id: string): Promise<{ summary: PackSummary; report: ImportReport } | null> {
    const summary = await this.repo.readSummary(id);
    const report = ImportReport.safeParse(await this.repo.readReport(id));
    return summary && report.success ? { summary, report: report.data } : null;
  }

  /** Для HTTP-раздачи: папка и имя файла на диске. `null` для невалидного id или неизвестного src. */
  async resolveMedia(packId: string, src: string): Promise<{ filePath: string; root: string } | null> {
    if (!PackId.safeParse(packId).success) return null;
    return this.repo.resolveMedia(packId, src);
  }
}

/** Собирает сервис с файловым хранилищем в `packsDir` (в main — `<DATA_DIR>/packs`). */
export function createPackService(packsDir: string): PackService {
  return new PackService(new PackRepository(packsDir));
}
