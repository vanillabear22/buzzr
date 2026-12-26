import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createEmptyDraft } from '../../shared/pack/draft.ts';
import { DraftRepository } from './DraftRepository.ts';

it('публикует только целые черновики и восстанавливает их отдельно от истории', async () => {
  const root = await mkdtemp(join(tmpdir(), 'buzzr-draft-'));
  try {
    const repo = new DraftRepository(join(root, 'drafts'));
    const id = 'a'.repeat(32);
    const doc = { id, revision: 1, updatedAt: new Date().toISOString(), name: '', questions: 0, draft: createEmptyDraft(), media: [] };
    await repo.create(id);
    expect(await repo.list()).toEqual([]);
    await repo.save(doc);
    await expect(repo.save({ ...doc, revision: -1 })).rejects.toThrow();
    expect(await repo.get(id)).toEqual(doc);
    await repo.save({ ...doc, revision: 2 });
    await mkdir(join(root, 'history'));
    await rm(join(root, 'history'), { recursive: true });
    const images = join(root, 'drafts', id, 'Images');
    await mkdir(images, { recursive: true });
    for (const ext of ['jpg', 'webp', 'avif']) await writeFile(join(images, `${'b'.repeat(32)}.${ext}`), '');
    const restarted = new DraftRepository(join(root, 'drafts'));
    await restarted.init();
    // вложения, на которые черновик не ссылается, убираются в любом формате
    expect(await readdir(images)).toEqual([]);
    expect(await restarted.list()).toMatchObject([{ id, revision: 2 }]);
    await expect(restarted.remove('../')).rejects.toThrow();
    await restarted.remove(id);
    expect(await repo.get(id)).toBeNull();
    await expect(repo.save(doc)).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
