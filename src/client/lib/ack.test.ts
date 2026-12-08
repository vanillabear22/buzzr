import { describe, expect, it } from 'vitest';
import { CallError, createCaller, describeError } from './ack.ts';

describe('createCaller', () => {
  it('возвращает data успешного ack', async () => {
    const call = createCaller(async () => ({ ok: true, data: { code: 'ABCD', hostToken: 't' } }));
    await expect(call('room:create', {})).resolves.toEqual({ code: 'ABCD', hostToken: 't' });
  });

  it('бросает CallError с кодом из ack-ошибки', async () => {
    const call = createCaller(async () => ({ ok: false, error: { code: 'room_full', message: 'x' } }));
    await expect(call('player:join', { code: 'ABCD', name: 'Аня' })).rejects.toMatchObject({ code: 'room_full' });
  });

  it('ответ не по схеме — bad_response', async () => {
    const call = createCaller(async () => ({ ok: true, data: { code: 123 } }));
    await expect(call('room:create', {})).rejects.toMatchObject({ code: 'bad_response' });
  });

  it('нет ответа за таймаут — timeout', async () => {
    const call = createCaller(() => Promise.reject(new Error('operation has timed out')));
    await expect(call('packs:list', {})).rejects.toMatchObject({ code: 'timeout' });
  });

  it('describeError даёт русский текст', () => {
    expect(describeError(new CallError('pack_in_use', ''))).toMatch(/Пакет выбран/);
    expect(describeError(new Error('boom'))).toMatch(/Ошибка сервера/);
  });
});
