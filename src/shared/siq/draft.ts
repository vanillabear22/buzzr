import { PackDraft } from '../pack/draft.ts';
import { ImportReport } from './report.ts';
import type { SiqImportResult } from './types.ts';

/** Передаём генератор с сервера. Копия не разделяет изменяемые данные с результатом импорта. */
export function draftFromImport(source: SiqImportResult, nextId: () => string) {
  const draft = PackDraft.parse({
    ...source.pack,
    draftVersion: 1,
    rounds: source.pack.rounds.map((round) => ({
      ...round, id: nextId(),
      themes: round.themes.map((theme) => ({
        ...theme, id: nextId(),
        questions: theme.questions.map((question) => ({ ...question, id: nextId() })),
      })),
    })),
  });
  return {
    draft,
    report: ImportReport.parse(source.report),
    media: source.media.map(({ path, data }) => ({ path, data: new Uint8Array(data) })),
  };
}
