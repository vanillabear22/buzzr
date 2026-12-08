import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../shared/protocol/index.ts';
import { handle, type TypedSocket } from './handle.ts';

type Listener = (...args: unknown[]) => void;

function fakeSocket() {
  const listeners = new Map<string, Listener>();
  const socket = { on: (event: string, listener: Listener) => void listeners.set(event, listener) };
  return { socket: socket as unknown as TypedSocket, listeners };
}

const logger = () => ({ error: vi.fn() });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('handle', () => {
  it('валидирует payload, вызывает fn и отвечает ok', async () => {
    const { socket, listeners } = fakeSocket();
    const fn = vi.fn(() => ({ playerId: 'p', token: 't' }));
    handle(socket, 'player:join', fn, logger());
    const ack = vi.fn();
    listeners.get('player:join')?.({ code: 'abcd', name: ' Аня ' }, ack);
    await tick();
    expect(fn).toHaveBeenCalledWith({ code: 'ABCD', name: 'Аня' });
    expect(ack).toHaveBeenCalledWith({ ok: true, data: { playerId: 'p', token: 't' } });
  });

  it('невалидный payload → invalid_payload, fn не вызывается', async () => {
    const { socket, listeners } = fakeSocket();
    const fn = vi.fn();
    handle(socket, 'player:join', fn, logger());
    const ack = vi.fn();
    listeners.get('player:join')?.({ code: 'x' }, ack);
    await tick();
    expect(fn).not.toHaveBeenCalled();
    expect(ack).toHaveBeenCalledWith({
      ok: false,
      error: { code: 'invalid_payload', message: expect.any(String) },
    });
    expect(JSON.stringify(ack.mock.calls)).not.toContain('zod');
  });

  it('AppError → ack с его кодом', async () => {
    const { socket, listeners } = fakeSocket();
    handle(socket, 'host:removePlayer', () => {
      throw new AppError('forbidden', 'Нельзя.');
    }, logger());
    const ack = vi.fn();
    listeners.get('host:removePlayer')?.({ playerId: 'p' }, ack);
    await tick();
    expect(ack).toHaveBeenCalledWith({ ok: false, error: { code: 'forbidden', message: 'Нельзя.' } });
  });

  it('прочие ошибки → internal без деталей и лог', async () => {
    const { socket, listeners } = fakeSocket();
    const log = logger();
    handle(socket, 'host:packInfo', () => Promise.reject(new Error('секрет /etc/passwd')), log);
    const ack = vi.fn();
    listeners.get('host:packInfo')?.({}, ack);
    await tick();
    expect(log.error).toHaveBeenCalledOnce();
    const response = ack.mock.calls[0]?.[0] as { error: { code: string; message: string } };
    expect(response.error.code).toBe('internal');
    expect(response.error.message).not.toContain('passwd');
  });

  it('работает без ack-колбэка и когда payload опущен', async () => {
    const { socket, listeners } = fakeSocket();
    const fn = vi.fn(() => ({}));
    handle(socket, 'screen:join', fn, logger());
    expect(() => listeners.get('screen:join')?.({ code: 'ABCD' })).not.toThrow();
    expect(() => listeners.get('screen:join')?.()).not.toThrow();
    await tick();
    expect(fn).toHaveBeenCalledOnce();
  });

  it('ack как единственный аргумент → invalid_payload', async () => {
    const { socket, listeners } = fakeSocket();
    handle(socket, 'screen:join', () => ({}), logger());
    const ack = vi.fn();
    listeners.get('screen:join')?.(ack);
    await tick();
    expect(ack.mock.calls[0]?.[0]).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
  });
});
