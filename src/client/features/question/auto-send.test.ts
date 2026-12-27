import { expect, it, vi } from 'vitest';
import { createAutoSend } from './auto-send.ts';

it('в ноль уходит набранный к этому моменту текст, второй раз не уходит', () => {
  const autoSend = createAutoSend();
  const send = vi.fn<(text: string) => void>();
  let text = 'Пуш';
  autoSend(null, () => send(text));
  autoSend(100, () => send(text));
  expect(send).not.toHaveBeenCalled();
  text = 'Пушкин';
  autoSend(0, () => send(text));
  autoSend(0, () => send(text));
  expect(send.mock.calls).toEqual([['Пушкин']]);
});
