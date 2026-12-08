import { describe, expect, it } from 'vitest';
import { ackSchema, clientEvents, RoomCodeInput } from './events.ts';
import { ERROR_CODES } from './errors.ts';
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
    expect(clientEvents['host:selectPack'].payload.safeParse({ packId: '../x' }).success).toBe(false);
  });

  it('ackSchema разбирает успех и ошибку', () => {
    const schema = ackSchema('player:join');
    expect(schema.safeParse({ ok: true, data: { playerId: 'a', token: 'b' } }).success).toBe(true);
    expect(schema.safeParse({ ok: false, error: { code: 'room_full', message: 'm' } }).success).toBe(true);
    expect(schema.safeParse({ ok: false, error: { code: 'bogus', message: 'm' } }).success).toBe(false);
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
        warnings: [{ code: 'missing_media', message: 'нет', location: { round: 'Р' } }],
      },
    };
    expect(UploadPackResponse.parse(body)).toEqual(body);
  });

  it('ошибка HTTP и параметры медиа', () => {
    expect(HttpErrorBody.safeParse({ error: { code: 'not_zip', message: 'm' } }).success).toBe(true);
    expect(HttpErrorBody.safeParse({ error: { code: 'x', message: 'm' } }).success).toBe(false);
    expect(MediaParams.safeParse({ packId: 'abc', '*': 'Images/a.jpg' }).success).toBe(true);
    expect(MediaParams.safeParse({ packId: 'a/b', '*': 'x' }).success).toBe(false);
  });
});
