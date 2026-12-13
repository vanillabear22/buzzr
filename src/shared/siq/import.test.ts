import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pack, Question, Round } from '../pack/index.ts';
import { importSiq } from './import.ts';
import { SiqImportError, type SiqImportErrorCode } from './types.ts';
import { buildSiq } from './testing/buildSiq.ts';
import { parseV4 } from './v4.ts';
import { parseV5 } from './v5.ts';

vi.mock('./v4.ts', () => ({ parseV4: vi.fn() }));
vi.mock('./v5.ts', () => ({ parseV5: vi.fn() }));

const question = (over: Partial<Question> = {}): Question => ({
  price: 100,
  type: 'simple',
  content: [{ kind: 'text', text: 'В', placement: 'screen' }],
  answerContent: [],
  answers: ['О'],
  wrongAnswers: [],
  authors: [],
  sources: [],
  ...over,
});

const round = (name: string, themes: Round['themes']): Round => ({ name, kind: 'standard', themes });

const pack = (rounds: Round[], over: Partial<Pack> = {}): Pack => ({
  formatVersion: 1,
  name: 'П',
  authors: [],
  sources: [],
  tags: [],
  rounds,
  ...over,
});

const okPack = pack([round('Р', [{ name: 'Т', questions: [question()] }])]);
const xml = (attrs: string, body = '') => `<?xml version="1.0"?><package ${attrs}>${body}</package>`;

function codeOf(fn: () => unknown): SiqImportErrorCode | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof SiqImportError) return e.code;
    throw e;
  }
  return undefined;
}

beforeEach(() => {
  vi.mocked(parseV4).mockReset().mockReturnValue(okPack);
  vi.mocked(parseV5).mockReset().mockReturnValue(okPack);
});

describe('importSiq: фатальные ошибки', () => {
  it('не zip → not_zip', () => {
    expect(codeOf(() => importSiq(strToU8('просто текст')))).toBe('not_zip');
  });

  it('нет content.xml → no_content_xml', () => {
    const nested = zipSync({ 'sub/content.xml': strToU8('<package/>') });
    expect(codeOf(() => importSiq(nested))).toBe('no_content_xml');
  });

  it('лимит распакованного размера → too_large', () => {
    const bytes = buildSiq({ contentXml: xml('version="5"') });
    expect(codeOf(() => importSiq(bytes, { maxUncompressedBytes: 10 }))).toBe('too_large');
  });

  it('битая ненужная запись не мешает импорту', () => {
    const name = 'Texts/other.xml';
    const archive = zipSync({
      [name]: [strToU8('<x>'.repeat(500)), { level: 6 }],
      'content.xml': strToU8(xml('version="5"')),
    });
    archive[30 + name.length] = 0xff;
    expect(importSiq(archive).report.sourceVersion).toBe(5);
  });

  it('битый XML → invalid_xml', () => {
    expect(codeOf(() => importSiq(buildSiq({ contentXml: '<package><round></package>' })))).toBe('invalid_xml');
  });

  it('нет корня package → no_package_root', () => {
    expect(codeOf(() => importSiq(buildSiq({ contentXml: '<other/>' })))).toBe('no_package_root');
  });

  it('version="6" → unsupported_version', () => {
    expect(codeOf(() => importSiq(buildSiq({ contentXml: xml('version="6"') })))).toBe('unsupported_version');
    expect(parseV5).not.toHaveBeenCalled();
  });

  it('исключение парсера → invalid_package без внутренностей', () => {
    vi.mocked(parseV5).mockImplementation(() => {
      throw new Error('secret internals');
    });
    try {
      importSiq(buildSiq({ contentXml: xml('version="5"') }));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(SiqImportError);
      expect((e as SiqImportError).code).toBe('invalid_package');
      expect((e as SiqImportError).message).not.toContain('secret');
    }
  });

  it('SiqImportError из парсера пробрасывается как есть', () => {
    vi.mocked(parseV4).mockImplementation(() => {
      throw new SiqImportError('invalid_package');
    });
    expect(() => importSiq(buildSiq({ contentXml: xml('version="4"') }))).toThrow(SiqImportError);
  });

  it('невалидный Pack от парсера → invalid_package', () => {
    vi.mocked(parseV5).mockReturnValue(
      pack([round('Р', [{ name: 'Т', questions: [question({ price: -5 })] }])]),
    );
    expect(codeOf(() => importSiq(buildSiq({ contentXml: xml('version="5"') })))).toBe('invalid_package');
  });
});

describe('importSiq: определение версии', () => {
  it.each([
    ['version="4"', 4],
    ['version="3"', 4],
    ['version="5"', 5],
    ['version=" 5 "', 5],
  ] as const)('%s → v%i', (attrs, version) => {
    const result = importSiq(buildSiq({ contentXml: xml(attrs) }));
    expect(result.report.sourceVersion).toBe(version);
    expect(vi.mocked(parseV4)).toHaveBeenCalledTimes(version === 4 ? 1 : 0);
    expect(vi.mocked(parseV5)).toHaveBeenCalledTimes(version === 5 ? 1 : 0);
  });

  it('без version: scenario где-либо → v4', () => {
    const body = '<rounds><round><themes><theme><questions><question><scenario/></question></questions></theme></themes></round></rounds>';
    expect(importSiq(buildSiq({ contentXml: xml('', body) })).report.sourceVersion).toBe(4);
  });

  it('version не число, scenario нет → v5', () => {
    expect(importSiq(buildSiq({ contentXml: xml('version="abc"', '<rounds/>') })).report.sourceVersion).toBe(5);
  });

  it('парсеру передаётся корневой узел package и контекст', () => {
    importSiq(buildSiq({ contentXml: xml('version="5" name="Имя"') }));
    const [doc, ctx] = vi.mocked(parseV5).mock.calls[0]!;
    expect(doc['@_name']).toBe('Имя');
    expect(typeof ctx.resolveMedia).toBe('function');
  });
});

describe('importSiq: пост-обработка', () => {
  const run = () => importSiq(buildSiq({ contentXml: xml('version="5"') }));

  it('удаляет пустые темы и раунды с предупреждениями, считает статистику', () => {
    vi.mocked(parseV5).mockReturnValue(
      pack([
        round('Р1', [
          { name: 'Пустая', questions: [] },
          { name: 'Т1', questions: [question(), question({ price: 200 })] },
        ]),
        round('Р2', [{ name: 'Пустая2', questions: [] }]),
      ]),
    );
    const { pack: result, report } = run();
    expect(result.rounds.map((r) => r.name)).toEqual(['Р1']);
    expect(result.rounds[0]?.themes.map((t) => t.name)).toEqual(['Т1']);
    expect(report.stats).toEqual({ rounds: 1, themes: 1, questions: 2, media: 0 });
    expect(report.warnings.map((w) => w.code)).toEqual([
      'empty_theme_removed',
      'empty_theme_removed',
      'empty_round_removed',
    ]);
    expect(report.warnings[0]?.location).toEqual({ round: 'Р1', theme: 'Пустая' });
  });

  it('финал не последним — предупреждение, последним — без него', () => {
    const final: Round = { ...round('Ф', [{ name: 'Т', questions: [question()] }]), kind: 'final' };
    const plain = round('Р', [{ name: 'Т', questions: [question()] }]);
    vi.mocked(parseV5).mockReturnValue(pack([final, plain]));
    expect(run().report.warnings).toEqual([{ code: 'final_not_last', location: { round: 'Ф' } }]);
    vi.mocked(parseV5).mockReturnValue(pack([plain, final]));
    expect(run().report.warnings).toEqual([]);
  });

  it('ничего не осталось → empty_package', () => {
    vi.mocked(parseV5).mockReturnValue(pack([round('Р', [{ name: 'Т', questions: [] }])]));
    expect(codeOf(run)).toBe('empty_package');
  });

  it('в media только использованные в итоговом Pack файлы, без дублей', () => {
    vi.mocked(parseV5).mockImplementation((_doc, ctx) => {
      const used = ctx.resolveMedia('image', 'a.png');
      ctx.resolveMedia('image', 'a.png');
      const logo = ctx.resolveMedia('image', 'logo.png');
      ctx.resolveMedia('audio', 'orphan.mp3'); // зарегистрирован, но в Pack не попал
      ctx.resolveMedia('video', 'missing.mp4');
      if (!used || !logo) throw new Error('нет файлов');
      const item = { kind: 'image' as const, src: used, placement: 'screen' as const, waitForFinish: true };
      return pack(
        [round('Р', [{ name: 'Т', questions: [question({ content: [item], answerContent: [item] })] }])],
        { logo },
      );
    });
    const result = importSiq(
      buildSiq({
        contentXml: xml('version="5"'),
        files: { 'Images/a.png': 'A', 'Images/logo.png': 'L', 'Audio/orphan.mp3': 'O' },
      }),
    );
    expect(result.media.map((m) => m.path).sort()).toEqual(['Images/a.png', 'Images/logo.png']);
    expect(result.report.stats.media).toBe(2);
    expect(result.report.warnings.map((w) => w.code)).toEqual(['missing_media']);
    const a = result.media.find((m) => m.path === 'Images/a.png');
    expect(a && new TextDecoder().decode(a.data)).toBe('A');
  });
});
