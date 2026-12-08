import { describe, expect, it } from 'vitest';
import { questionTypeLabel } from './format.ts';

describe('format', () => {
  it('тип вопроса: известный по-русски, неизвестный как есть', () => {
    expect(questionTypeLabel('stake')).toBe('Аукцион');
    expect(questionTypeLabel('weird')).toBe('weird');
  });
});
