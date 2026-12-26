import type { AnswerOption } from '../../../shared/pack/index.ts';
import type { PackDraft } from '../../../shared/pack/draft.ts';

export type Choice = Pick<PackDraft['rounds'][number]['themes'][number]['questions'][number], 'answers' | 'options'>;

const blank = (label: string, text = ''): AnswerOption => ({ label, item: { kind: 'text', text, placement: 'screen' } });

/** Меняет список вариантов на месте: метки A, B, C… идут по порядку, отметка «правильный» остаётся на своём варианте. */
export function editOptions(q: Choice, change: (options: AnswerOption[]) => void) {
  const options = q.options ?? [];
  const right = options.find(({ label }) => label === q.answers[0]);
  change(options);
  options.forEach((option, i) => { option.label = String.fromCharCode(65 + i); });
  q.options = options;
  q.answers = right && options.includes(right) ? [right.label] : [];
}

/** Первое добавление превращает правильный ответ в отмеченный вариант A и даёт пустой B. */
export function addOption(q: Choice) {
  if (q.options?.length) {
    editOptions(q, (options) => { options.push(blank('')); });
    return;
  }
  q.options = [blank('A', q.answers.find((answer) => answer.trim())), blank('B')];
  q.answers = ['A'];
}

/** Удаление последнего варианта возвращает текстовый ответ. */
export function removeOption(q: Choice, index: number) {
  const [first, second] = q.options ?? [];
  if (first && !second) {
    delete q.options;
    q.answers = [first.item.kind === 'text' ? first.item.text : ''];
    return;
  }
  editOptions(q, (options) => { options.splice(index, 1); });
}
