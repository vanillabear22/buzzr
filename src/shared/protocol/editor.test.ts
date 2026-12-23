import { describe, expect, it } from 'vitest';
import { createEmptyDraft } from '../pack/draft.ts';
import { editor } from './editor.ts';

const id = 'a'.repeat(32);
const version = { id, revision: 1 };
const summary = { ...version, name: '', questions: 0, updatedAt: new Date(0).toISOString() };

describe('редактор', () => {
  it('проверяет сессию, список и документ', () => {
    expect(editor.session.safeParse({ token: id + id }).success).toBe(true);
    expect(editor.session.safeParse({ token: '' }).success).toBe(false);
    expect(editor.library.parse([{ ...summary, issues: 2 }])).toEqual([{ ...summary, issues: 2 }]);
    expect(editor.library.safeParse([summary]).success).toBe(false);
    const draft = createEmptyDraft();
    expect(editor.document.parse({ ...summary, draft, media: [] }).draft).toEqual(draft);
    expect(editor.save.parse({ ...version, draft }).draft).toEqual(draft);
    expect(editor.save.safeParse({ ...version, draft: {} }).success).toBe(false);
  });

  it('запрещает неверные ревизии и пути', () => {
    for (const schema of [editor.remove, editor.export, editor.play]) {
      expect(schema.parse(version)).toEqual(version);
      expect(schema.safeParse({ id, revision: 0 }).success).toBe(false);
      expect(schema.safeParse({ ...version, id: '../' }).success).toBe(false);
    }
    expect(editor.media.safeParse({ id, path: 'Images/../x.png' }).success).toBe(false);
    expect(editor.upload.safeParse({ path: 'Audio/a.mp3', size: 12 }).success).toBe(true);
  });

  it('требует явного решения по импорту и возвращает только коды ошибок', () => {
    const report = { sourceVersion: 5, stats: { rounds: 1, themes: 1, questions: 1, media: 0 }, warnings: [] };
    expect(editor.previewImport.parse({ importId: id, name: 'Пакет', report }).report).toEqual(report);
    expect(editor.finishImport.safeParse({ importId: id }).success).toBe(false);
    expect(editor.finishImport.parse({ importId: id, confirm: false }).confirm).toBe(false);
    const error = { code: 'draft_invalid', issues: [{ code: 'required', nodeId: null, path: ['name'] }] };
    expect(editor.failure.parse({ error: { ...error, message: 'internal details' } })).toEqual({ error });
    expect(editor.failure.safeParse({ error: { code: 'unknown' } }).success).toBe(false);
  });
});
