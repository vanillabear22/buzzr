import { describe, expect, it } from 'vitest';
import { createParseSession } from './media.ts';
import { buildSiq } from './testing/buildSiq.ts';
import { openZip } from './zip.ts';

const session = (files: Record<string, string>) =>
  createParseSession(openZip(buildSiq({ contentXml: '<a/>', files })));

describe('createParseSession', () => {
  it('разрешает файл и регистрирует использование без дублей', () => {
    const s = session({ 'Images/%D0%A4.png': 'x' });
    expect(s.ctx.resolveMedia('image', 'Ф.png')).toBe('Images/Ф.png');
    expect(s.ctx.resolveMedia('image', '%D0%A4.png')).toBe('Images/Ф.png');
    expect([...s.usedMedia.keys()]).toEqual(['Images/Ф.png']);
    expect(s.warnings).toEqual([]);
  });

  it('папка зависит от типа', () => {
    const s = session({ 'Audio/a.mp3': 'x', 'Video/v.mp4': 'x', 'Html/h.html': 'x' });
    expect(s.ctx.resolveMedia('audio', 'a.mp3')).toBe('Audio/a.mp3');
    expect(s.ctx.resolveMedia('video', 'v.mp4')).toBe('Video/v.mp4');
    expect(s.ctx.resolveMedia('html', 'h.html')).toBe('Html/h.html');
    expect(s.ctx.resolveMedia('image', 'a.mp3')).toBeNull();
  });

  it('src канонизируется по имени в архиве (другой регистр)', () => {
    const s = session({ 'Images/PIC.JPG': 'x' });
    expect(s.ctx.resolveMedia('image', 'pic.jpg')).toBe('Images/PIC.JPG');
  });

  it('нет файла → missing_media и null', () => {
    const s = session({});
    expect(s.ctx.resolveMedia('image', 'no.png', { round: 'Р', question: 100 })).toBeNull();
    expect(s.warnings).toHaveLength(1);
    expect(s.warnings[0]).toMatchObject({ code: 'missing_media', location: { round: 'Р', question: 100 } });
    expect(s.usedMedia.size).toBe(0);
  });

  it.each(['../x.png', 'a/b.png', '..', '', '%2E%2E', '%2e%2e%2fx', 'a\\b.png'])(
    'небезопасное имя %j → unsafe_media_path',
    (name) => {
      const s = session({ 'Images/x.png': 'x' });
      expect(s.ctx.resolveMedia('image', name)).toBeNull();
      expect(s.warnings[0]?.code).toBe('unsafe_media_path');
    },
  );

  it('warn добавляет предупреждение с локацией и без', () => {
    const s = session({});
    s.ctx.warn('external_media', { value: 'http://x' }, { theme: 'Т' });
    s.ctx.warn('invalid_price', { price: 'x' });
    expect(s.warnings).toEqual([
      { code: 'external_media', params: { value: 'http://x' }, location: { theme: 'Т' } },
      { code: 'invalid_price', params: { price: 'x' } },
    ]);
  });
});
