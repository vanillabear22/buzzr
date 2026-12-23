import { describe, expect, it } from 'vitest';
import { ImportWarning } from '../../../shared/protocol/index.ts';
import { warningText } from './import-warnings.ts';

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
