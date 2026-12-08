import { describe, expect, it } from 'vitest';
import { formatLag, formatScore, formatSeconds, parseScoreInput, questionTypeLabel } from './format.ts';

describe('format', () => {
  it('отставание с запятой и плюсом', () => {
    expect(formatLag(120)).toBe('+0,12 с');
    expect(formatLag(0)).toBe('+0,00 с');
    expect(formatLag(1500)).toBe('+1,50 с');
  });

  it('секунды округляются вверх', () => {
    expect(formatSeconds(6100)).toBe('7 с');
    expect(formatSeconds(0)).toBe('0 с');
  });

  it('счёт с настоящим минусом', () => {
    expect(formatScore(-300)).toBe('−300');
    expect(formatScore(0)).toBe('0');
    expect(formatScore(1200)).toMatch(/^1\s200$/);
  });

  it('тип вопроса: известный по-русски, неизвестный как есть', () => {
    expect(questionTypeLabel('stake')).toBe('Аукцион');
    expect(questionTypeLabel('weird')).toBe('weird');
  });

  it('ввод счёта', () => {
    expect(parseScoreInput('300')).toBe(300);
    expect(parseScoreInput(' -50 ')).toBe(-50);
    expect(parseScoreInput('−50')).toBe(-50);
    expect(parseScoreInput('')).toBeNull();
    expect(parseScoreInput('1,5')).toBeNull();
    expect(parseScoreInput('abc')).toBeNull();
    expect(parseScoreInput('123456789')).toBeNull();
  });
});
