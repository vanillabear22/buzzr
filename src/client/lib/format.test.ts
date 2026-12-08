import { describe, expect, it } from 'vitest';
import { buildJoinUrl, formatBytes, normalizeCode, plural, resolveJoinUrl, summarizeWarnings } from './format.ts';

describe('format', () => {
  it('formatBytes', () => {
    expect(formatBytes(512)).toBe('512 Б');
    expect(formatBytes(1536)).toBe('1,5 КБ');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5,0 МБ');
  });

  it('plural', () => {
    const forms = ['вопрос', 'вопроса', 'вопросов'] as const;
    expect([1, 2, 5, 11, 21, 112].map((n) => plural(n, forms))).toEqual([
      'вопрос',
      'вопроса',
      'вопросов',
      'вопросов',
      'вопрос',
      'вопросов',
    ]);
  });

  it('summarizeWarnings считает по кодам и сортирует по убыванию', () => {
    const summary = summarizeWarnings([{ code: 'missing_media' }, { code: 'invalid_price' }, { code: 'missing_media' }]);
    expect(summary).toEqual([
      { code: 'missing_media', count: 2 },
      { code: 'invalid_price', count: 1 },
    ]);
  });

  it('код комнаты и ссылка входа', () => {
    expect(normalizeCode('  abcd ')).toBe('ABCD');
    expect(buildJoinUrl('http://192.168.1.5:5173', 'ABCD')).toBe('http://192.168.1.5:5173/join/ABCD');
  });
});

describe('resolveJoinUrl', () => {
  const lan = { origin: 'http://192.168.1.5:5173', hostname: '192.168.1.5' };
  const local = { origin: 'http://localhost:5173', hostname: 'localhost' };

  it('ссылка сервера в приоритете', () => {
    expect(resolveJoinUrl('http://10.0.0.2:5173/join/ABCD', local, 'ABCD')).toBe('http://10.0.0.2:5173/join/ABCD');
  });

  it('фолбэк от адреса страницы', () => {
    expect(resolveJoinUrl(null, lan, 'ABCD')).toBe('http://192.168.1.5:5173/join/ABCD');
  });

  it('для localhost фолбэка нет', () => {
    expect(resolveJoinUrl(null, local, 'ABCD')).toBeNull();
    expect(resolveJoinUrl(null, { origin: 'http://127.0.0.1:3000', hostname: '127.0.0.1' }, 'ABCD')).toBeNull();
  });
});
