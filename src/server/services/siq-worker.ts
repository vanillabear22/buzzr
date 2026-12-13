import { parentPort, workerData } from 'node:worker_threads';
import { importSiq, SiqImportError } from '../../shared/siq/index.ts';

/** Разбор `.siq` вне основного потока: ответ — результат или код ошибки импорта (`null` — сбой). */
try {
  const result = importSiq(workerData as Uint8Array);
  // одинаковый буфер нельзя передать дважды: медиа могут быть срезами одного буфера
  const buffers = [...new Set(result.media.map((file) => file.data.buffer))].filter((b) => b instanceof ArrayBuffer);
  parentPort?.postMessage({ ok: true, result }, buffers);
} catch (error) {
  if (!(error instanceof SiqImportError)) throw error;
  parentPort?.postMessage({ ok: false, code: error.code });
}
