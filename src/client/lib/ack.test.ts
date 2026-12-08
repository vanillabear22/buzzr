import { describe, expect, it } from 'vitest';
import { CallError, createCaller, describeError, isCallError } from './ack.ts';

describe('createCaller', () => {
  it('возвращает data успешного ack', async () => {
    const call = createCaller(async () => ({ ok: true, data: { code: 'ABCD', hostToken: 't' } }));
    await expect(call('room:create', {})).resolves.toEqual({ code: 'ABCD', hostToken: 't' });
  });

  it('бросает CallError с кодом из ack-ошибки', async () => {
    const call = createCaller(async () => ({ ok: false, error: { code: 'room_full' } }));
    await expect(call('player:join', { code: 'ABCD', name: 'Аня' })).rejects.toMatchObject({ code: 'room_full' });
  });

  it('ответ не по схеме — bad_response', async () => {
    const call = createCaller(async () => ({ ok: true, data: { code: 123 } }));
    await expect(call('room:create', {})).rejects.toMatchObject({ code: 'bad_response' });
  });

  it('нет ответа за таймаут — timeout', async () => {
    const call = createCaller(() => Promise.reject(new Error('operation has timed out')));
    await expect(call('host:packInfo', {})).rejects.toMatchObject({ code: 'timeout' });
  });

  it('describeError даёт русский текст', () => {
    expect(describeError(new CallError('no_pack', ''))).toMatch(/выберите пакет/);
    expect(describeError(new Error('boom'))).toMatch(/Ошибка сервера/);
  });
});

describe('isCallError', () => {
  it('совпадает только с CallError и нужным кодом', () => {
    expect(isCallError(new CallError('forbidden', ''), 'forbidden')).toBe(true);
    expect(isCallError(new CallError('forbidden', ''), 'timeout')).toBe(false);
    expect(isCallError(new Error('forbidden'), 'forbidden')).toBe(false);
    expect(isCallError(undefined, 'forbidden')).toBe(false);
  });
});
