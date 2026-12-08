import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

/** У каждого процесса своя папка. Второй сервер может работать с тем же DATA_DIR. */
export async function createSessionDirectory(dataDir: string) {
  const root = join(dataDir, 'runtime');
  await mkdir(root, { recursive: true, mode: 0o700 });
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const match = /^session-([1-9]\d{0,9})-[a-zA-Z0-9]{6}$/.exec(entry.name);
    if (!entry.isDirectory() || !match) continue;
    const pid = Number(match[1]);
    try {
      process.kill(pid, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
        await rm(join(root, entry.name), { recursive: true, force: true });
      }
    }
  }
  const path = await mkdtemp(join(root, `session-${process.pid}-`));
  return { path, close: () => rm(path, { recursive: true, force: true, maxRetries: 3 }) };
}
