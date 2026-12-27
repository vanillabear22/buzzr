import { expect, it } from 'vitest';
import type { HostView } from '../../../shared/game/index.ts';
import { cardClosed, cardKey } from './closed-card.ts';

const question = (questionIndex: number, hostMode: HostView['hostMode'] = 'auto') =>
  ({ hostMode, phase: { kind: 'question', round: { index: 0 }, themeIndex: 1, questionIndex } }) as unknown as HostView;

it('карточка открыта до конца вопроса, на следующем снова закрыта', () => {
  const first = question(0);
  expect(cardClosed(first, null)).toBe(true);
  const opened = cardKey(first);
  expect(cardClosed(first, opened)).toBe(false);
  expect(cardClosed(question(1), opened)).toBe(true);
});

it('финал тоже закрыт; при человеке и вне вопроса закрывать нечего', () => {
  const final = { hostMode: 'auto', phase: { kind: 'final', round: { index: 1 } } } as unknown as HostView;
  expect(cardClosed(final, cardKey(question(0)))).toBe(true);
  expect(cardClosed(final, cardKey(final))).toBe(false);
  expect(cardClosed(question(0, 'human'), null)).toBe(false);
  expect(cardClosed({ hostMode: 'auto', phase: { kind: 'lobby' } }, null)).toBe(false);
});
