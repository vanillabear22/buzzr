import { describe, expect, it } from 'vitest';
import { ImportWarning } from '../../../shared/protocol/index.ts';
import { warningText } from './import-warnings.ts';

describe('warningText', () => {
  it('старое предупреждение с message без params отдаёт message', () => {
    const legacy = ImportWarning.parse({ code: 'unknown_question_type', message: 'Старый текст' });
    expect(warningText(legacy)).toBe('Старый текст');
  });

  it('новое предупреждение собирается из params', () => {
    const text = warningText({ code: 'unknown_question_type', params: { type: 'zzz' } });
    expect(text).toContain('zzz');
  });
});
