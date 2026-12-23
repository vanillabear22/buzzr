import { describe, expect, it } from 'vitest';
import { m } from '../../i18n/index.ts';
import { createEmptyDraft, type PackDraft } from '../../../shared/pack/draft.ts';
import { issueMap, subtree, type Issue } from './names.ts';

const issue = (code: Issue['code'], nodeId: string | null, ...path: Issue['path']): Issue => ({ code, nodeId, path });

describe('issueMap', () => {
  it('группирует причины узла по полю и не берёт чужие узлы', () => {
    const issues = [
      issue('required', 'q1', 'rounds', 0, 'themes', 0, 'questions', 0, 'content'),
      issue('missing_media', 'q1', 'rounds', 0, 'themes', 0, 'questions', 0, 'content', 1),
      issue('invalid_price', 'q2', 'rounds', 0, 'themes', 0, 'questions', 1, 'price'),
      issue('required', null, 'name'),
    ];
    expect(issueMap(issues, 'q1')).toEqual({ content: [m.ed_required(), m.ed_missing()] });
    expect(issueMap(issues, null)).toEqual({ name: [m.ed_required()] });
  });

  it('пустой раунд и пустая тема называют, что добавить', () => {
    expect(issueMap([issue('required', 'r', 'rounds', 0, 'themes')], 'r')).toEqual({ themes: [m.ed_need_theme()] });
    expect(issueMap([issue('required', 't', 'rounds', 0, 'themes', 0, 'questions')], 't')).toEqual({ questions: [m.ed_need_question()] });
  });
});

describe('subtree', () => {
  const draft = createEmptyDraft();
  type Cell = PackDraft['rounds'][number]['themes'][number]['questions'][number];
  const cell = (id: string): Cell => ({
    id, price: 100, type: 'simple', answers: [], wrongAnswers: [], authors: [], sources: [], content: [], answerContent: [],
  });
  const [q1, q2] = [cell('q1'), cell('q2')];
  draft.rounds.push({ id: 'r', name: '1', kind: 'standard', themes: [{ id: 't', name: '', questions: [q1, q2] }] });

  it('раунд, тема и вопрос захватывают всё вложенное', () => {
    expect(subtree(draft, [0, -1, -1])).toEqual(['r', 't', 'q1', 'q2']);
    expect(subtree(draft, [0, 0, -1])).toEqual(['t', 'q1', 'q2']);
    expect(subtree(draft, [0, 0, 1])).toEqual(['q2']);
  });

  it('пустой выбор ничего не захватывает', () => {
    expect(subtree(draft, [3, -1, -1])).toEqual([]);
  });
});
