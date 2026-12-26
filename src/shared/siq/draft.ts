import { PackDraft } from '../pack/draft.ts';
import type { ContentItem } from '../pack/index.ts';
import { ImportReport } from './report.ts';
import type { SiqImportResult } from './types.ts';

/** SIQ v5 хранит длительность в целых секундах: дробная из исходника не дала бы экспортировать копию. */
const wholeSeconds = (item: ContentItem) => item.durationSec === undefined ? item : { ...item, durationSec: Math.round(item.durationSec) };

/** Передаём генератор с сервера. Копия не разделяет изменяемые данные с результатом импорта. */
export function draftFromImport(source: SiqImportResult, nextId: () => string) {
  const draft = PackDraft.parse({
    ...source.pack,
    draftVersion: 1,
    rounds: source.pack.rounds.map((round) => ({
      ...round, id: nextId(),
      themes: round.themes.map((theme) => ({
        ...theme, id: nextId(),
        questions: theme.questions.map((question) => ({
          ...question, id: nextId(), content: question.content.map(wholeSeconds), answerContent: question.answerContent.map(wholeSeconds),
        })),
      })),
    })),
  });
  return {
    draft,
    report: ImportReport.parse(source.report),
    media: source.media.map(({ path, data }) => ({ path, data: new Uint8Array(data) })),
  };
}
