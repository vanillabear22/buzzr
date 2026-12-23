import { describe, expect, it } from 'vitest';
import { CallError, type Caller } from './ack.ts';
import { bootstrapHost, joinAsPlayer, retryDelay, startPlayer } from './session.ts';
import { createTokenStore, type KeyValueStorage } from './tokens.ts';

function newStore() {
  const data = new Map<string, string>();
  const storage: KeyValueStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
  return createTokenStore(storage);
}

/** Фейковый Caller: записывает вызовы, ответы задаются по имени события. */
function fakeCaller(handlers: Record<string, (payload: unknown) => unknown>) {
  const calls: string[] = [];
  const call = (async (event: string, payload: unknown) => {
    calls.push(event);
    const handler = handlers[event];
    if (!handler) throw new Error(`нет обработчика ${event}`);
    return handler(payload);
  }) as unknown as Caller;
  return { call, calls };
}

const notFound = () => {
  throw new CallError('not_found', '');
};

const roomNotFound = () => {
  throw new CallError('room_not_found', '');
};

describe('bootstrapHost', () => {
  it('без сохранённой комнаты создаёт новую и сохраняет токен', async () => {
    const store = newStore();
    const { call, calls } = fakeCaller({ 'room:create': () => ({ code: 'ABCD', hostToken: 'h' }) });
    await expect(bootstrapHost(call, store)).resolves.toEqual({ session: { code: 'ABCD', hostToken: 'h' }, lostRoom: null });
    expect(calls).toEqual(['host:listRooms', 'room:create']);
    expect(store.getHost()).toEqual({ code: 'ABCD', hostToken: 'h' });
  });

  it('своей комнаты нет, а на сервере есть другие: предлагает выбор, не создавая комнату', async () => {
    const store = newStore();
    const room = { code: 'QWER', packName: null, phase: 'board', players: 2, connectedPlayers: 2, hostConnected: false, lastActiveAt: 0 };
    const { call, calls } = fakeCaller({ 'host:listRooms': () => ({ rooms: [room] }) });
    await expect(bootstrapHost(call, store)).resolves.toEqual({ session: null, rooms: [room], lostRoom: null });
    expect(calls).toEqual(['host:listRooms']);
  });

  it('с сохранённой комнатой возвращается в неё', async () => {
    const store = newStore();
    store.setHost({ code: 'ABCD', hostToken: 'h' });
    const { call, calls } = fakeCaller({ 'host:resume': () => ({}) });
    await expect(bootstrapHost(call, store)).resolves.toEqual({ session: { code: 'ABCD', hostToken: 'h' }, lostRoom: null });
    expect(calls).toEqual(['host:resume']);
  });

  it('not_found при resume: создаёт новую комнату без пометки о потере', async () => {
    const store = newStore();
    store.setHost({ code: 'ABCD', hostToken: 'old' });
    const { call, calls } = fakeCaller({
      'host:resume': notFound,
      'room:create': () => ({ code: 'WXYZ', hostToken: 'new' }),
    });
    await expect(bootstrapHost(call, store)).resolves.toEqual({ session: { code: 'WXYZ', hostToken: 'new' }, lostRoom: null });
    expect(calls).toEqual(['host:resume', 'host:listRooms', 'room:create']);
    expect(store.getHost()?.hostToken).toBe('new');
  });

  it('room_not_found при resume: новая комната и код пропавшей', async () => {
    const store = newStore();
    store.setHost({ code: 'ABCD', hostToken: 'old' });
    const { call } = fakeCaller({
      'host:resume': roomNotFound,
      'room:create': () => ({ code: 'WXYZ', hostToken: 'new' }),
    });
    await expect(bootstrapHost(call, store)).resolves.toEqual({ session: { code: 'WXYZ', hostToken: 'new' }, lostRoom: 'ABCD' });
  });

  it('прочая ошибка не стирает токен и не создаёт комнату', async () => {
    const store = newStore();
    store.setHost({ code: 'ABCD', hostToken: 'h' });
    const { call, calls } = fakeCaller({
      'host:resume': () => {
        throw new CallError('timeout', '');
      },
    });
    await expect(bootstrapHost(call, store)).rejects.toMatchObject({ code: 'timeout' });
    expect(calls).toEqual(['host:resume']);
    expect(store.getHost()).not.toBeNull();
  });
});

describe('startPlayer', () => {
  it('без токена просит имя', async () => {
    const { call, calls } = fakeCaller({});
    await expect(startPlayer(call, newStore(), 'ABCD')).resolves.toEqual({ kind: 'needs_name', reason: 'new' });
    expect(calls).toEqual([]);
  });

  it('с токеном делает resume', async () => {
    const store = newStore();
    store.setPlayer('ABCD', { playerId: 'p', token: 't' });
    const { call, calls } = fakeCaller({ 'player:resume': () => ({ playerId: 'p' }) });
    await expect(startPlayer(call, store, 'ABCD')).resolves.toEqual({ kind: 'joined', session: { playerId: 'p', token: 't' } });
    expect(calls).toEqual(['player:resume']);
  });

  it('отвергнутый токен очищается, игрок видит форму', async () => {
    const store = newStore();
    store.setPlayer('ABCD', { playerId: 'p', token: 't' });
    const { call } = fakeCaller({ 'player:resume': notFound });
    await expect(startPlayer(call, store, 'ABCD')).resolves.toEqual({ kind: 'needs_name', reason: 'token_rejected' });
    expect(store.getPlayer('ABCD')).toBeNull();
  });

  it('комнаты нет: room_closed, токен очищается', async () => {
    const store = newStore();
    store.setPlayer('ABCD', { playerId: 'p', token: 't' });
    const { call } = fakeCaller({ 'player:resume': roomNotFound });
    await expect(startPlayer(call, store, 'ABCD')).resolves.toEqual({ kind: 'room_closed' });
    expect(store.getPlayer('ABCD')).toBeNull();
  });
});

describe('joinAsPlayer', () => {
  it('сохраняет токен по коду комнаты', async () => {
    const store = newStore();
    const { call } = fakeCaller({ 'player:join': () => ({ playerId: 'p', token: 't' }) });
    await joinAsPlayer(call, store, 'ABCD', 'Аня');
    expect(store.getPlayer('ABCD')).toEqual({ playerId: 'p', token: 't' });
    expect(store.getName()).toBe('Аня');
  });

  it('при отказе имя не запоминается', async () => {
    const store = newStore();
    const { call } = fakeCaller({ 'player:join': roomNotFound });
    await expect(joinAsPlayer(call, store, 'ABCD', 'Аня')).rejects.toThrow();
    expect(store.getName()).toBeNull();
  });
});

describe('retryDelay', () => {
  it('2 с, 5 с, затем раз в 10 с', () => {
    expect([1, 2, 3, 10].map(retryDelay)).toEqual([2000, 5000, 10000, 10000]);
  });
});
