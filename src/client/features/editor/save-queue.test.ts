import { expect, it } from 'vitest';
import { createEmptyDraft } from '../../../shared/pack/draft.ts';
import { createSaveQueue } from './save-queue.ts';

const initial = {
  id: 'a'.repeat(32), revision: 1, draft: createEmptyDraft(), media: [],
  name: '', questions: 0, updatedAt: new Date(0).toISOString(),
};

it('пока первая запись в пути, объединяет правки и использует полученную ревизию', async () => {
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  const calls: [number, string][] = [];
  const queue = createSaveQueue(initial, async ({ revision, draft }) => {
    calls.push([revision, draft.name]);
    if (revision === 1) await delayed;
    return { ...initial, revision: revision + 1, draft: structuredClone(draft) };
  });
  queue.change((draft) => { draft.name = 'А'; });
  const first = queue.flush();
  queue.change((draft) => { draft.name = 'Б'; });
  queue.change((draft) => { draft.name = 'В'; });
  const second = queue.flush();
  expect(calls).toEqual([[1, 'А']]);
  expect(queue.dirty()).toBe(true);
  release();
  const results = await Promise.all([first, second]);
  expect(results.map((doc) => doc.revision)).toEqual([3, 3]);
  expect(queue.snapshot().draft.name).toBe('В');
  expect(queue.dirty()).toBe(false);
  await queue.flush();
  expect(calls).toEqual([[1, 'А'], [2, 'В']]);
});

it('после ошибки сохраняет правки для копии и повторяет запись с последней подтверждённой версии', async () => {
  let attempt = 0;
  const queue = createSaveQueue(initial, async ({ draft, revision }) => {
    if (++attempt === 2) throw new Error('conflict');
    return { ...initial, draft, revision: revision + 1 };
  });
  queue.change((draft) => { draft.name = 'А'; });
  await queue.flush();
  queue.change((draft) => { draft.name = 'Б'; });
  await expect(queue.flush()).rejects.toThrow('conflict');
  expect(queue.dirty()).toBe(true);
  expect(queue.snapshot()).toMatchObject({ revision: 2, draft: { name: 'Б' } });
  await expect(queue.flush()).resolves.toMatchObject({ revision: 3, draft: { name: 'Б' } });
  expect(queue.dirty()).toBe(false);
});
