import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, GameRecord, gameSummary } from '../game/index.ts';
import { ackSchema, clientEvents, HostIntent, RoomCodeInput, serverEvents } from './events.ts';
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

  it('проверяет цель, позицию и громкость команд воспроизведения', () => {
    const schema = clientEvents['host:mediaCommand'].payload;
    const target = { context: 'ABCD:question:0:1:0:question:pk', index: 0 };
    expect(serverEvents['screen:mediaCommand']).toBe(schema);
    expect(schema.parse({ type: 'enableSound', context: target.context })).toEqual({ type: 'enableSound', context: target.context });
    expect(schema.safeParse({ ...target, type: 'seek', position: 1.5 }).success).toBe(true);
    expect(schema.safeParse({ ...target, type: 'volume', volume: 0 }).success).toBe(true);
    expect(schema.safeParse({ ...target, type: 'volume', volume: 1.01 }).success).toBe(false);
    expect(schema.safeParse({ ...target, type: 'seek', position: Infinity }).success).toBe(false);
    expect(schema.safeParse({ ...target, type: 'pause', index: -1 }).success).toBe(false);
    expect(schema.safeParse({ ...target, type: 'restart', context: '' }).success).toBe(false);
    expect(schema.safeParse({ type: 'play', context: target.context }).success).toBe(false);
  });

  it('проверяет сообщения о состоянии медиаплеера', () => {
    const schema = clientEvents['screen:mediaStatus'].payload;
    const status = { context: 'ABCD:question:0:1:0:question:pk', index: 1, position: 0, duration: null, volume: 0.6, state: 'blocked' };
    expect(serverEvents['host:mediaStatus']).toBe(schema);
    expect(schema.parse(status)).toEqual(status);
    expect(schema.safeParse({ ...status, duration: NaN }).success).toBe(false);
    expect(schema.safeParse({ ...status, position: -0.5 }).success).toBe(false);
    expect(schema.safeParse({ ...status, state: 'buffering' }).success).toBe(false);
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

  it('снимок из «Моих пакетов» — sourceVersion draft', () => {
    const draft = { ...summary, sourceVersion: 'draft' };
    expect(PackSummary.parse(draft)).toEqual(draft);
    expect(UploadPackResponse.parse({ pack: draft, report: { sourceVersion: 'draft', stats: { rounds: 1, themes: 1, questions: 5, media: 0 }, warnings: [] } }).pack).toEqual(draft);
    expect(PackSummary.safeParse({ ...summary, sourceVersion: 6 }).success).toBe(false);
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
    const name = '0123456789abcdef0123456789abcdef';
    for (const file of [name, `${name}.jpg`]) expect(MediaParams.safeParse({ packId: 'abc', '*': file }).success).toBe(true);
    for (const file of ['Images/a.jpg', `${name}.JPG`, `../${name}`, 'x']) {
      expect(MediaParams.safeParse({ packId: 'abc', '*': file }).success, file).toBe(false);
    }
    expect(MediaParams.safeParse({ packId: 'a/b', '*': name }).success).toBe(false);
  });

  it('HostIntent разбирает намерения и отклоняет плохие индексы и счёт', () => {
    const payload = clientEvents['host:action'].payload;
    expect(HostIntent.parse({ type: 'pick', themeIndex: 1, questionIndex: 2 })).toEqual({ type: 'pick', themeIndex: 1, questionIndex: 2 });
    for (const type of ['start', 'openButtons', 'reveal', 'next', 'undo', 'skipRound', 'finishGame']) {
      expect(payload.safeParse({ type }).success).toBe(true);
    }
    expect(payload.safeParse({ type: 'judge', correct: true }).success).toBe(true);
    expect(payload.safeParse({ type: 'setChooser', playerId: 'p1' }).success).toBe(true);
    expect(payload.safeParse({ type: 'setChooser' }).success).toBe(false);
    expect(payload.safeParse({ type: 'judge' }).success).toBe(false);
    expect(payload.safeParse({ type: 'pick', themeIndex: -1, questionIndex: 0 }).success).toBe(false);
    expect(payload.safeParse({ type: 'pick', themeIndex: 0, questionIndex: 1.5 }).success).toBe(false);
    expect(payload.safeParse({ type: 'adjustScore', playerId: 'p1', score: 1.5 }).success).toBe(false);
    expect(payload.safeParse({ type: 'adjustScore', playerId: 'p1', score: -300 }).success).toBe(true);
    expect(payload.safeParse({ type: 'nope' }).success).toBe(false);
  });

  it('старт: случайные особые вопросы необязательны, неверный выбор отклоняется', () => {
    const accepts = (randomSpecials: unknown) => HostIntent.safeParse({ type: 'start', randomSpecials }).success;
    for (const percent of [null, 5, 100]) expect(accepts({ percent, types: ['stake', 'secret'] })).toBe(true);
    for (const percent of [4, 101, 12.5]) expect(accepts({ percent, types: ['stake'] })).toBe(false);
    for (const types of [[], ['simple'], ['secretNoQuestion']]) expect(accepts({ percent: null, types })).toBe(false);
  });

  it('оценка 1–5 у ведущего и игрока, история партий без лога ответов', () => {
    for (const event of ['host:action', 'player:action'] as const) {
      const payload = clientEvents[event].payload;
      expect(payload.safeParse({ type: 'rate', stars: 5 }).success).toBe(true);
      for (const stars of [0, 6, 2.5]) expect(payload.safeParse({ type: 'rate', stars }).success).toBe(false);
    }
    const record = {
      formatVersion: 1, id: 'g_1', packId: 'pk', packName: 'Пакет', rounds: 2, questions: 10,
      startedAt: '2026-12-23T18:00:00.000Z', finishedAt: '2026-12-23T19:30:00.000Z',
      players: [{ id: 'p1', name: 'Аня 2', enteredName: 'Аня', color: 1, score: 300, correct: 3, wrong: 1 }],
      answers: [{ playerId: 'p1', round: 1, theme: 'Ф', price: 0, correct: true, delta: 40, final: true, text: 'Ответ' }],
      ratings: [4, 5],
    };
    expect(GameRecord.parse(record)).toEqual(record);
    const summary = gameSummary(GameRecord.parse(record));
    expect(summary).not.toHaveProperty('answers');
    expect(clientEvents['host:history'].ack.parse({ games: [{ ...summary, answers: record.answers }] })).toEqual({ games: [summary] });
    expect(clientEvents['host:deleteHistoryGame'].payload.safeParse({ id: '../x' }).success).toBe(false);
  });

  it('HostIntent updateSettings: полные настройки в границах', () => {
    const payload = clientEvents['host:action'].payload;
    expect(payload.safeParse({ type: 'updateSettings', settings: DEFAULT_SETTINGS }).success).toBe(true);
    expect(payload.safeParse({ type: 'updateSettings', settings: { ...DEFAULT_SETTINGS, buzzSec: 0 } }).success).toBe(false);
    expect(payload.safeParse({ type: 'updateSettings' }).success).toBe(false);
  });

  it('автоведущий: режим с пульта, выбор вопроса и письменный ответ с телефона', () => {
    const host = clientEvents['host:action'].payload;
    expect(host.safeParse({ type: 'setHostMode', mode: 'auto' }).success).toBe(true);
    expect(host.safeParse({ type: 'setHostMode', mode: 'ai' }).success).toBe(false);
    const player = clientEvents['player:action'].payload;
    expect(player.safeParse({ type: 'pick', themeIndex: 0, questionIndex: 2 }).success).toBe(true);
    expect(player.safeParse({ type: 'pick', themeIndex: -1, questionIndex: 2 }).success).toBe(false);
    expect(player.parse({ type: 'submitAnswer', text: '  Пушкин ' })).toEqual({ type: 'submitAnswer', text: 'Пушкин' });
    expect(player.safeParse({ type: 'submitAnswer', text: '' }).success).toBe(true);
    expect(player.safeParse({ type: 'submitAnswer', text: 'я'.repeat(201) }).success).toBe(false);
  });

  it('player:buzz; отдельного события выбора вопроса нет', () => {
    expect('player:pick' in clientEvents).toBe(false);
    expect(clientEvents['player:buzz'].payload.safeParse({}).success).toBe(true);
  });

  it('коды ошибок правил этапа 3 доступны в сокете', () => {
    for (const code of ['not_playing', 'wrong_phase', 'not_your_turn', 'cannot_buzz', 'nothing_to_undo']) {
      expect(ERROR_CODES).toContain(code);
    }
  });
});
