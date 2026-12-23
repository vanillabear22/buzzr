import type { PackDraft } from '../../../shared/pack/draft.ts';
import type { DraftDocument, DraftVersion } from '../../../shared/protocol/editor.ts';

type Write = (request: DraftVersion & { draft: PackDraft }) => Promise<DraftDocument>;

/** Один запрос за раз. Все ожидающие flush получают последнюю подтверждённую ревизию. */
export function createSaveQueue(initial: DraftDocument, write: Write) {
  let saved = initial;
  let current = initial.draft;
  let pending: Promise<DraftDocument> | undefined;

  async function drain() {
    while (current !== saved.draft) {
      const snapshot = current;
      saved = await write({ id: saved.id, revision: saved.revision, draft: snapshot });
      if (current === snapshot) current = saved.draft;
    }
    return saved;
  }

  return {
    change(fn: (copy: PackDraft) => void) {
      const next = structuredClone(current);
      fn(next);
      current = next;
      return next;
    },
    dirty: () => current !== saved.draft,
    snapshot: () => ({ id: saved.id, revision: saved.revision, draft: current }),
    flush() {
      pending ??= drain().finally(() => { pending = undefined; });
      return pending;
    },
  };
}
