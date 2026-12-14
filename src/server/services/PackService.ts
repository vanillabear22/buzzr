import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { getAsset, isSea } from 'node:sea';
import { Worker } from 'node:worker_threads';
import { mediaUrl } from '../../shared/game/index.ts';
import { Pack } from '../../shared/pack/index.ts';
import { HistoryId, ImportReport, PackId, type PackInfo, type PackSummary } from '../../shared/protocol/index.ts';
import { SiqImportError, type SiqImportErrorCode, type SiqImportResult } from '../../shared/siq/index.ts';
import { PackRepository, type MediaNames } from '../storage/PackRepository.ts';
import { PackHistoryRepository } from '../storage/PackHistoryRepository.ts';
import type { PackLibrary } from './ports.ts';

type WorkerReply = { ok: true; result: SiqImportResult } | { ok: false; code: SiqImportErrorCode };

function startWorker(bytes: Uint8Array): Worker {
  // в buzzr.exe воркер — отдельный CJS-бандл в assets; import.meta там пустой, поэтому URL считаем только вне SEA
  if (isSea()) return new Worker(getAsset('siq-worker.cjs', 'utf8'), { eval: true, workerData: bytes });
  // в dev и тестах Node исполняет .ts сам; в сборке рядом лежит .js
  const url = new URL(import.meta.url.endsWith('.ts') ? './siq-worker.ts' : './siq-worker.js', import.meta.url);
  return new Worker(url, { workerData: bytes });
}

/** Разбор `.siq` в отдельном потоке: сервер не замирает на больших пакетах. Падение потока — обычная ошибка (→ `internal`). */
export function importInWorker(bytes: Uint8Array): Promise<SiqImportResult> {
  return new Promise((resolve, reject) => {
    const worker = startWorker(bytes);
    worker.once('message', (reply: WorkerReply) => {
      if (reply.ok) resolve(reply.result);
      else reject(new SiqImportError(reply.code));
    });
    worker.once('error', reject);
    worker.once('exit', (code) => reject(new Error(`siq worker exited with code ${code}`)));
  });
}

/**
 * Пакеты: исходный `.siq` — в истории с момента импорта, `data/packs/<id>` — распакованный кэш
 * (packs, И8): нет папки, а `.siq` есть — пакет распаковывается заново под тем же id.
 */
export class PackService implements PackLibrary {
  private readonly archiving = new Map<string, Promise<void>>();
  private readonly rebuilding = new Map<string, Promise<boolean>>();

  constructor(
    private readonly repo: PackRepository,
    readonly history = new PackHistoryRepository(join(repo.root, '..', 'history')),
    private readonly parse: (bytes: Uint8Array) => Promise<SiqImportResult> = importInWorker,
  ) {}

  async recordPlayed(summary: PackSummary, at: number, inUse: ReadonlySet<string>): Promise<void> {
    const writing = this.history.record(summary, at, inUse);
    this.archiving.set(summary.id, writing);
    try {
      await writing;
    } finally {
      if (this.archiving.get(summary.id) === writing) this.archiving.delete(summary.id);
    }
  }

  /**
   * Подготавливает хранилище при старте: удаляет недописанные загрузки и пакеты, на которые не ссылается
   * ни одна восстановленная комната (`keep`), и их несыгранные `.siq`. Записи истории не затрагиваются.
   */
  async init(keep: ReadonlySet<string> = new Set()): Promise<void> {
    await this.repo.init();
    for (const summary of await this.repo.list()) {
      if (!keep.has(summary.id)) await this.repo.remove(summary.id);
    }
    await this.history.pruneUnplayed(keep);
  }

  async get(id: string): Promise<{ summary: PackSummary; pack: Pack; media: MediaNames } | null> {
    if (!PackId.safeParse(id).success || !(await this.cached(id))) return null;
    const summary = await this.repo.readSummary(id);
    if (!summary) return null;
    const pack = Pack.safeParse(await this.repo.readPack(id));
    return pack.success ? { summary, pack: pack.data, media: (await this.repo.readMedia(id)) ?? {} } : null;
  }

  async info(id: string): Promise<PackInfo | null> {
    const stored = await this.get(id);
    if (!stored) return null;
    const { summary, pack, media } = stored;
    const { authors, sources, tags, comment, date, language, publisher, difficulty, restriction, logo, rounds } = pack;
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
      sources,
      tags,
      comment,
      date,
      language,
      publisher,
      difficulty,
      restriction,
      ...(logo && media[logo] ? { logoUrl: mediaUrl(id, media[logo]) } : {}),
      rounds: rounds.map(({ themes, ...round }) => ({
        ...round,
        themes: themes.map(({ questions, ...theme }) => ({ ...theme, questions: questions.length })),
      })),
    };
  }

  /** Пакет больше не нужен комнатам: удаляется кэш и `.siq`, если пакет не сыгран. */
  async remove(id: string): Promise<boolean> {
    if (!PackId.safeParse(id).success) return false;
    await this.archiving.get(id)?.catch(() => {});
    if (HistoryId.safeParse(id).success) await this.history.dropUnplayed(id);
    if ((await this.repo.readSummary(id))?.id !== id) return false;
    return this.repo.remove(id);
  }

  /** id пакета — sha256 файла: тот же файл второй раз не разбирается, комнаты делят один пакет. */
  async importSiq(bytes: Uint8Array): Promise<{ summary: PackSummary; report: ImportReport }> {
    const id = createHash('sha256').update(bytes).digest('hex');
    const existing = await this.published(id);
    if (existing) {
      await this.history.store(id, bytes);
      return existing;
    }
    const { pack, media, report } = await this.parse(bytes);
    await this.history.store(id, bytes);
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
      await this.repo.save(id, { pack, summary, report, media });
    } catch (error) {
      // тот же файл одновременно загрузила другая комната и уже опубликовала
      const raced = await this.published(id);
      if (raced) return raced;
      throw error;
    }
    return { summary, report };
  }

  /** Кэш распакованного пакета есть или восстановлен из `.siq` истории. */
  private async cached(id: string): Promise<boolean> {
    if (await this.repo.readSummary(id)) return true;
    if (!HistoryId.safeParse(id).success || !(await this.history.has(id))) return false;
    let job = this.rebuilding.get(id);
    if (!job) {
      // битый .siq или ошибка записи — пакета нет (pack_not_found), а не падение
      job = this.history.read(id).then((bytes) => this.importSiq(bytes)).then(() => true, () => false)
        .finally(() => this.rebuilding.delete(id));
      this.rebuilding.set(id, job);
    }
    return job;
  }

  private async published(id: string): Promise<{ summary: PackSummary; report: ImportReport } | null> {
    const summary = await this.repo.readSummary(id);
    const report = ImportReport.safeParse(await this.repo.readReport(id));
    return summary && report.success ? { summary, report: report.data } : null;
  }

  /** Для HTTP-раздачи: папка и имя файла на диске. `null` для невалидного id или неизвестного имени. */
  async resolveMedia(packId: string, name: string): Promise<{ filePath: string; root: string } | null> {
    if (!PackId.safeParse(packId).success) return null;
    return this.repo.resolveMedia(packId, name);
  }
}

/** Собирает сервис с файловым хранилищем в `packsDir` (в main — `<DATA_DIR>/packs`). */
export function createPackService(packsDir: string): PackService {
  return new PackService(new PackRepository(packsDir));
}
