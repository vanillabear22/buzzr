import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../shared/game/index.ts';
import { fieldBounds, parseField, withField } from './settings-form.ts';

describe('settings-form', () => {
  it('границы берутся из схемы', () => {
    expect(fieldBounds('buzzSec')).toEqual({ min: 1, max: 60 });
    expect(fieldBounds('roundMin')).toEqual({ min: 0, max: 180 });
  });

  it('parseField принимает целые в границах и отвергает остальное', () => {
    expect(parseField('buzzSec', '10')).toEqual({ ok: true, value: 10 });
    expect(parseField('roundMin', '0')).toEqual({ ok: true, value: 0 });
    for (const raw of ['', ' ', '0', '61', '1.5', '-3', 'abc']) {
      expect(parseField('buzzSec', raw).ok).toBe(false);
    }
  });

  it('withField меняет только поле и молчит при отсутствии изменений или ошибке', () => {
    expect(withField(DEFAULT_SETTINGS, 'answerSec', '30')).toEqual({ ...DEFAULT_SETTINGS, answerSec: 30 });
    expect(withField(DEFAULT_SETTINGS, 'answerSec', String(DEFAULT_SETTINGS.answerSec))).toBeNull();
    expect(withField(DEFAULT_SETTINGS, 'answerSec', '1')).toBeNull();
  });
});
