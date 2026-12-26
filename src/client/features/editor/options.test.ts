import { expect, it } from 'vitest';
import { addOption, editOptions, removeOption, type Choice } from './options.ts';

const view = (q: Choice) => q.options?.map(({ label, item }) => `${label}${label === q.answers[0] ? '*' : ''} ${item.kind === 'text' ? item.text : item.src}`);
const texts = (...values: string[]): Choice => {
  const q: Choice = { answers: [values[0] ?? ''] };
  addOption(q);
  editOptions(q, (options) => {
    options.splice(1);
    for (const text of values.slice(1)) options.push({ label: '', item: { kind: 'text', text, placement: 'screen' } });
  });
  return q;
};

it('первое добавление берёт правильный ответ, дальше — пустые варианты', () => {
  const q: Choice = { answers: [' ', 'Фейк', 'Подделка'] };
  addOption(q);
  expect(view(q)).toEqual(['A* Фейк', 'B ']);
  addOption(q);
  expect(view(q)).toEqual(['A* Фейк', 'B ', 'C ']);
});

it('перестановка и удаление пересчитывают метки, отметка остаётся на том же варианте', () => {
  const q = texts('один', 'два', 'три');
  editOptions(q, (options) => { options.splice(2, 0, ...options.splice(0, 1)); });
  expect(view(q)).toEqual(['A два', 'B три', 'C* один']);
  removeOption(q, 0);
  expect(view(q)).toEqual(['A три', 'B* один']);
  removeOption(q, 1);
  expect(q.answers).toEqual([]);
  expect(view(q)).toEqual(['A три']);
});

it('удаление последнего варианта возвращает текстовый ответ', () => {
  const q = texts('один');
  removeOption(q, 0);
  expect(q).toEqual({ answers: ['один'] });
});
