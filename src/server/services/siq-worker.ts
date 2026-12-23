import { parentPort, workerData } from 'node:worker_threads';
import { exportSiq, SiqExportError } from '../../shared/siq/export.ts';
import { importSiq, SiqImportError, type SiqImportResult } from '../../shared/siq/index.ts';

if (!(workerData instanceof Uint8Array)) {
  const job = workerData as Pick<SiqImportResult, 'pack' | 'media'>;
  try {
    const bytes = exportSiq(job.pack, job.media);
    parentPort?.postMessage({ ok: true, bytes }, [bytes.buffer]);
  } catch (error) {
    parentPort?.postMessage({ ok: false, code: error instanceof SiqExportError ? error.code : 'export_failed' });
  }
} else {
  try {
    const result = importSiq(workerData);
    // одинаковый буфер нельзя передать дважды: медиа могут быть срезами одного буфера
    const buffers = [...new Set(result.media.map((file) => file.data.buffer))].filter((b) => b instanceof ArrayBuffer);
    parentPort?.postMessage({ ok: true, result }, buffers);
  } catch (error) {
    if (!(error instanceof SiqImportError)) throw error;
    parentPort?.postMessage({ ok: false, code: error.code });
  }
}
