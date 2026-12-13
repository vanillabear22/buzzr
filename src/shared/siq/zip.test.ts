import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { SiqImportError } from './types.ts';
import { buildSiq } from './testing/buildSiq.ts';
import { openZip, safeDecode } from './zip.ts';

const bytes = (s: string) => strToU8(s);

describe('safeDecode', () => {
  it('декодирует и не падает на битых последовательностях', () => {
    expect(safeDecode('%D0%A4')).toBe('Ф');
    expect(safeDecode('100%.jpg')).toBe('100%.jpg');
  });
});

describe('openZip', () => {
  it('не-zip → not_zip', () => {
    expect(() => openZip(bytes('hello'))).toThrow(SiqImportError);
    try {
      openZip(bytes('hello'));
    } catch (e) {
      expect((e as SiqImportError).code).toBe('not_zip');
    }
  });

  it('находит файл по точному имени', () => {
    const zip = openZip(buildSiq({ contentXml: '<a/>', files: { 'Images/a.jpg': 'x' } }));
    expect(zip.find('Images', 'a.jpg')?.path).toBe('Images/a.jpg');
    expect(zip.find('Images', 'b.jpg')).toBeUndefined();
  });

  it('имя в архиве URL-кодировано, ссылка декодирована', () => {
    const zip = openZip(buildSiq({ contentXml: '<a/>', files: { 'Images/%D0%A4%D0%BE%D1%82%D0%BE.png': 'x' } }));
    expect(zip.find('Images', 'Фото.png')?.path).toBe('Images/Фото.png');
  });

  it('имя в архиве декодировано, ссылка URL-кодирована', () => {
    const zip = openZip(buildSiq({ contentXml: '<a/>', files: { 'Images/Фото.png': 'x' } }));
    expect(zip.find('Images', '%D0%A4%D0%BE%D1%82%D0%BE.png')?.path).toBe('Images/Фото.png');
  });

  it('буквальное имя с процентом предпочтительнее декодированного', () => {
    const zip = openZip(buildSiq({ contentXml: '<a/>', files: { 'Images/a%20b.png': 'lit', 'Images/a b.png': 'dec' } }));
    const found = zip.find('Images', 'a%20b.png');
    expect(found && new TextDecoder().decode(found.data)).toBe('lit');
  });

  it('фолбэк без учёта регистра, включая папку', () => {
    const zip = openZip(buildSiq({ contentXml: '<a/>', files: { 'images/PIC.JPG': 'x' } }));
    expect(zip.find('Images', 'pic.jpg')?.path).toBe('images/PIC.JPG');
  });

  it('нормализует NFC', () => {
    const decomposed = 'é.png';
    const zip = openZip(buildSiq({ contentXml: '<a/>', files: { [`Images/${decomposed}`]: 'x' } }));
    expect(zip.find('Images', 'é.png')?.path).toBe('Images/é.png');
  });

  it('пропускает директории', () => {
    const zip = openZip(zipSync({ 'content.xml': bytes('<a/>'), 'Images/': new Uint8Array(0) }));
    expect(zip.find('Images', '')).toBeUndefined();
  });

  it('content.xml в корне без учёта регистра, вложенный не считается', () => {
    expect(openZip(zipSync({ 'Content.XML': bytes('<a/>') })).findRoot('content.xml')).toBeDefined();
    expect(openZip(zipSync({ 'sub/content.xml': bytes('<a/>') })).findRoot('content.xml')).toBeUndefined();
  });

  it('обратный слеш как разделитель пути', () => {
    const zip = openZip(zipSync({ 'content.xml': bytes('<a/>'), 'Images\\pic.jpg': bytes('x') }));
    expect(zip.find('Images', 'pic.jpg')?.path).toBe('Images/pic.jpg');
  });

  it('ненужные записи не распаковываются: битая запись не мешает', () => {
    const name = 'Texts/authors.xml';
    const archive = zipSync({
      [name]: [bytes('<x>'.repeat(500)), { level: 6 }],
      'content.xml': bytes('<a/>'),
      'Images/a.jpg': bytes('x'),
    });
    // Первая запись: локальный заголовок 30 байт + имя, затем сжатые данные. 0xFF — недопустимый блок deflate.
    archive[30 + name.length] = 0xff;
    expect(() => unzipSync(archive)).toThrow();
    const zip = openZip(archive);
    expect(zip.findRoot('content.xml')).toBeDefined();
    expect(zip.find('Images', 'a.jpg')).toBeDefined();
    expect(zip.find('Texts', 'authors.xml')).toBeUndefined();
  });

  it('превышение лимита → too_large', () => {
    const archive = buildSiq({ contentXml: '<a/>', files: { 'Images/a.jpg': 'x'.repeat(1000) } });
    expect(openZip(archive, { maxUncompressedBytes: 2000 }).find('Images', 'a.jpg')).toBeDefined();
    try {
      openZip(archive, { maxUncompressedBytes: 500 });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(SiqImportError);
      expect((e as SiqImportError).code).toBe('too_large');
    }
  });

  it('заниженный в заголовках размер не обходит лимит: считаются реальные байты', () => {
    const archive = zipSync({ 'content.xml': bytes('<a/>'), 'Images/a.jpg': [bytes('x'.repeat(100_000)), { level: 9 }] });
    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
    // заявленный размер 1 байт: в локальных заголовках (смещение 22) и в центральном каталоге (смещение 24)
    for (let i = 0; i + 4 <= archive.length; i++) {
      const signature = view.getUint32(i, true);
      if (signature === 0x04034b50 && view.getUint32(i + 22, true) === 100_000) view.setUint32(i + 22, 1, true);
      if (signature === 0x02014b50 && view.getUint32(i + 24, true) === 100_000) view.setUint32(i + 24, 1, true);
    }
    expect(() => openZip(archive, { maxUncompressedBytes: 50_000 })).toThrowError(
      expect.objectContaining({ code: 'too_large' }),
    );
  });

  it('лимит не учитывает ненужные записи', () => {
    const archive = zipSync({
      'content.xml': bytes('<a/>'),
      'Texts/big.xml': bytes('x'.repeat(5000)),
    });
    expect(() => openZip(archive, { maxUncompressedBytes: 100 })).not.toThrow();
  });
});
