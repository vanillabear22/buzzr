import { describe, expect, it } from 'vitest';
import { autoPauseAction } from './media-autopause.ts';

describe('autoPauseAction', () => {
  it('начало ответа — пауза, повторное открытие кнопок — продолжение', () => {
    expect(autoPauseAction('open', 'answering')).toBe('pause');
    expect(autoPauseAction('reading', 'answering')).toBe('pause');
    expect(autoPauseAction('answering', 'open')).toBe('resume');
  });

  it('остальные переходы ничего не делают', () => {
    expect(autoPauseAction('answering', 'answering')).toBeNull();
    expect(autoPauseAction('reading', 'open')).toBeNull();
    expect(autoPauseAction('answering', 'awaitReveal')).toBeNull();
    expect(autoPauseAction(null, 'reading')).toBeNull();
  });
});
