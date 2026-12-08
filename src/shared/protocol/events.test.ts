import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../game/index.ts';
import { ackSchema, clientEvents, HostIntent, RoomCodeInput } from './events.ts';
import { ERROR_CODES } from './errors.ts';
import { ImportReport } from '../siq/report.ts';
import { HttpErrorBody, MediaParams, PackSummary, UploadPackResponse } from './http.ts';

describe('clientEvents', () => {
  it('нормализует код комнаты и имя', () => {
    expect(RoomCodeInput.parse(' abcd ')).toBe('ABCD');
    const parsed = clientEvents['player:join'].payload.parse({ code: 'abcd', name: '  Аня ' });
    expect(parsed).toEqual({ code: 'ABCD', name: 'Аня' });
  });

  it('отклоняет плохие payload', () => {
    expect(clientEvents['player:join'].payload.safeParse({ code: 'ABCD', name: '' }).success).toBe(false);
    expect(clientEvents['player:join'].payload.safeParse({ code: 'ABC', name: 'x' }).success).toBe(false);
    expect(clientEvents['host:packInfo'].payload.safeParse(null).success).toBe(false);
  });

  it('ackSchema разбирает успех и ошибку', () => {
    const schema = ackSchema('player:join');
    expect(schema.safeParse({ ok: true, data: { playerId: 'a', token: 'b' } }).success).toBe(true);
    expect(schema.safeParse({ ok: false, error: { code: 'room_full' } }).success).toBe(true);
    expect(schema.safeParse({ ok: false, error: { code: 'bogus' } }).success).toBe(false);
  });

  it('коды ошибок включают правила и транспорт', () => {
    for (const code of ['room_full', 'invalid_payload', 'not_found', 'forbidden', 'internal']) {
      expect(ERROR_CODES).toContain(code);
    }
  });
});

describe('http', () => {
  const summary = {
    id: 'abc_1',
    name: 'Пакет',
    rounds: 1,
    questions: 5,
    mediaCount: 0,
    sizeBytes: 10,
    importedAt: new Date(0).toISOString(),
    sourceVersion: 5,
    warnings: 0,
  };

  it('PackSummary и ответ загрузки', () => {
    expect(PackSummary.parse(summary)).toEqual(summary);
    const body = {
      pack: summary,
      report: {
        sourceVersion: 5,
        stats: { rounds: 1, themes: 1, questions: 5, media: 0 },
        warnings: [{ code: 'missing_media', params: { file: 'a.png', folder: 'Images' }, location: { round: 'Р' } }],
      },
    };
    expect(UploadPackResponse.parse(body)).toEqual(body);
  });

  it('старый сохранённый отчёт с message в warnings читается, message сохраняется', () => {
    const legacy = {
      sourceVersion: 4,
      stats: { rounds: 1, themes: 1, questions: 1, media: 0 },
      warnings: [{ code: 'missing_media', message: 'Файл не найден', location: { round: 'Р' } }],
    };
    expect(ImportReport.parse(legacy).warnings).toEqual([{ code: 'missing_media', message: 'Файл не найден', location: { round: 'Р' } }]);
  });

  it('ошибка HTTP и параметры медиа', () => {
    expect(HttpErrorBody.safeParse({ error: { code: 'not_zip' } }).success).toBe(true);
    expect(HttpErrorBody.safeParse({ error: { code: 'x' } }).success).toBe(false);
    expect(MediaParams.safeParse({ packId: 'abc', '*': 'Images/a.jpg' }).success).toBe(true);
    expect(MediaParams.safeParse({ packId: 'a/b', '*': 'x' }).success).toBe(false);
  });

  it('HostIntent разбирает намерения и отклоняет плохие индексы и счёт', () => {
    const payload = clientEvents['host:action'].payload;
    expect(HostIntent.parse({ type: 'pick', themeIndex: 1, questionIndex: 2 })).toEqual({ type: 'pick', themeIndex: 1, questionIndex: 2 });
    for (const type of ['start', 'openButtons', 'reveal', 'next', 'undo', 'skipRound']) {
      expect(payload.safeParse({ type }).success).toBe(true);
    }
    expect(payload.safeParse({ type: 'judge', correct: true }).success).toBe(true);
    expect(payload.safeParse({ type: 'judge' }).success).toBe(false);
    expect(payload.safeParse({ type: 'pick', themeIndex: -1, questionIndex: 0 }).success).toBe(false);
    expect(payload.safeParse({ type: 'pick', themeIndex: 0, questionIndex: 1.5 }).success).toBe(false);
    expect(payload.safeParse({ type: 'adjustScore', playerId: 'p1', score: 1.5 }).success).toBe(false);
    expect(payload.safeParse({ type: 'adjustScore', playerId: 'p1', score: -300 }).success).toBe(true);
    expect(payload.safeParse({ type: 'nope' }).success).toBe(false);
  });

  it('HostIntent updateSettings: полные настройки в границах', () => {
    const payload = clientEvents['host:action'].payload;
    expect(payload.safeParse({ type: 'updateSettings', settings: DEFAULT_SETTINGS }).success).toBe(true);
    expect(payload.safeParse({ type: 'updateSettings', settings: { ...DEFAULT_SETTINGS, buzzSec: 0 } }).success).toBe(false);
    expect(payload.safeParse({ type: 'updateSettings' }).success).toBe(false);
  });

  it('player:pick и player:buzz', () => {
    expect(clientEvents['player:pick'].payload.safeParse({ themeIndex: 0, questionIndex: 3 }).success).toBe(true);
    expect(clientEvents['player:pick'].payload.safeParse({ themeIndex: 0 }).success).toBe(false);
    expect(clientEvents['player:buzz'].payload.safeParse({}).success).toBe(true);
  });

  it('коды ошибок правил этапа 3 доступны в сокете', () => {
    for (const code of ['not_playing', 'wrong_phase', 'not_your_turn', 'cannot_buzz', 'false_start', 'nothing_to_undo']) {
      expect(ERROR_CODES).toContain(code);
    }
  });
});
