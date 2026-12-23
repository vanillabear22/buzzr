import { describe, expect, it } from 'vitest';
import { ImportWarning } from '../../../shared/protocol/index.ts';
import { groupWarnings, warningText } from './import-warnings.ts';

describe('warningText', () => {
  it('старое предупреждение с message без params отдаёт message', () => {
    const legacy = ImportWarning.parse({ code: 'unknown_question_type', message: 'Старый текст' });
    expect(warningText(legacy)).toBe('Старый текст');
  });

  it('отличает неподдерживаемый файл от отсутствующего', () => {
    const params = { file: 'a.gif', folder: 'Images' };
    const text = warningText({ code: 'unsupported_media', params });
    expect(text).toContain('Images/a.gif');
    expect(text).toContain('не поддерживает');
    expect(text).not.toBe(warningText({ code: 'missing_media', params }));
  });

  it('новое предупреждение собирается из params', () => {
    const text = warningText({ code: 'unknown_question_type', params: { type: 'zzz' } });
    expect(text).toContain('zzz');
  });
});

describe('groupWarnings', () => {
  const theme = (name: string, question?: number) => ({ round: '3', theme: name, question });
  const forAll = { code: 'unsupported_question_type', params: { type: 'forAll' } } as const;

  it('36 предупреждений одной темы сворачиваются в 3 строки с ценами', () => {
    const warnings: ImportWarning[] = Array.from({ length: 12 }, (_, i) => [
      { ...forAll, location: theme('Кино', (i + 1) * 100) },
      { code: 'unsupported_param' as const, params: { name: 'answerOptions', reason: 'unsupported' }, location: theme('Кино', (i + 1) * 100) },
      { code: 'unsupported_param' as const, params: { name: 'answerType', reason: 'unsupported' }, location: theme('Кино', (i + 1) * 100) },
    ]).flat();
    const groups = groupWarnings(warnings);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.place).toBe('3 · Кино');
    expect(groups[0]?.lines).toHaveLength(3);
    expect(groups[0]?.lines[0]?.prices).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200]);
  });

  it('темы в порядке пакета, предупреждения без темы — в начале', () => {
    const groups = groupWarnings([
      { ...forAll, location: theme('Б', 100) },
      { code: 'unsafe_media_path', params: { file: '../x' } },
      { ...forAll, location: theme('А', 100) },
      { code: 'final_not_last', location: { round: 'Финал' } },
    ]);
    expect(groups.map((g) => g.place)).toEqual(['', 'Финал', '3 · Б', '3 · А']);
    expect(groups[0]?.lines[0]?.prices).toEqual([]);
  });
});
