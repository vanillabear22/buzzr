import { Pack } from '../../shared/pack/index.ts';
import { PackId, type PackSummary } from '../../shared/protocol/index.ts';
import { importSiq, type ImportReport } from '../../shared/siq/index.ts';
import { PackRepository } from '../storage/PackRepository.ts';
import type { PackLibrary } from './ports.ts';

export class PackService implements PackLibrary {
  constructor(private readonly repo: PackRepository) {}

  /** Подготавливает хранилище (удаляет недописанные загрузки). Вызывать при старте. */
  init(): Promise<void> {
    return this.repo.init();
  }

  async list(): Promise<PackSummary[]> {
    const all = await this.repo.list();
    return all.sort((a, b) => (a.importedAt < b.importedAt ? 1 : a.importedAt > b.importedAt ? -1 : 0));
  }

  async get(id: string): Promise<{ summary: PackSummary; pack: Pack } | null> {
    if (!PackId.safeParse(id).success) return null;
    const summary = await this.repo.readSummary(id);
    if (!summary) return null;
    const pack = Pack.safeParse(await this.repo.readPack(id));
    return pack.success ? { summary, pack: pack.data } : null;
  }

  async remove(id: string): Promise<boolean> {
    if (!PackId.safeParse(id).success) return false;
    return this.repo.remove(id);
  }

  async importSiq(bytes: Uint8Array): Promise<{ summary: PackSummary; report: ImportReport }> {
    const { pack, media, report } = importSiq(bytes);
    const id = this.repo.newId();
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
    await this.repo.save(id, { pack, summary, report, media });
    return { summary, report };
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
