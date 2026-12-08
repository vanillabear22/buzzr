import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ack, ClientToServerEvents, ServerToClientEvents } from '../../shared/protocol/index.ts';
import { samplePack } from '../../shared/game/testing.ts';
import type { PackLibrary, SaveStore } from '../services/ports.ts';
import { RoomService, cryptoRandom, realScheduler } from '../services/RoomService.ts';
import { SocketBroadcaster } from './broadcaster.ts';
import { registerSocket, type SocketData } from './socket.ts';
import type { TypedServer } from './handle.ts';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let http: HttpServer;
let io: TypedServer<SocketData>;
let rooms: RoomService;
let fakeAddress: string | null = null;
let url: string;
const clients: ClientSocket[] = [];

const saves: SaveStore = {
  save: () => Promise.resolve(),
  loadAll: () => Promise.resolve([]),
  remove: () => Promise.resolve(),
};
const packs: PackLibrary = {
  list: () => Promise.resolve([]),
  get: (id) =>
    Promise.resolve(
      id === 'p1'
        ? {
            summary: { id, name: 'Пакет', rounds: 1, questions: 1, mediaCount: 0, sizeBytes: 1, importedAt: '2026-01-01T00:00:00.000Z', sourceVersion: 5 as const, warnings: 0 },
            pack: samplePack(),
          }
        : null,
    ),
  remove: () => Promise.resolve(false),
  importSiq: () => Promise.reject(new Error('not used')),
};

beforeEach(async () => {
  const broadcaster = new SocketBroadcaster();
  const logger = { error: vi.fn() };
  rooms = new RoomService({
    broadcaster,
    packs,
    saves,
    now: Date.now,
    random: cryptoRandom,
    scheduler: realScheduler,
    addresses: () => [{ address: '192.168.1.5', interfaceName: 'Wi-Fi' }],
    publicPort: 3000,
    logger,
  });
  http = createServer();
  fakeAddress = null;
  io = registerSocket(http, { rooms, logger, broadcaster, allowRemoteHost: false });
  // подмена адреса клиента: тест-клиент всегда с 127.0.0.1
  io.use((socket, next) => {
    if (fakeAddress) Object.defineProperty(socket.handshake, 'address', { value: fakeAddress });
    next();
  });
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  await io.close();
});

async function client(): Promise<ClientSocket> {
  const socket: ClientSocket = connect(url, { transports: ['websocket'], forceNew: true });
  clients.push(socket);
  await new Promise<void>((resolve) => socket.on('connect', resolve));
  return socket;
}

function call(socket: ClientSocket, event: keyof ClientToServerEvents, payload: unknown): Promise<Ack<Record<string, unknown>>> {
  const loose = socket as unknown as { emit(e: string, p: unknown, cb: (ack: Ack<Record<string, unknown>>) => void): void };
  return new Promise((resolve) => loose.emit(event, payload, resolve));
}

function once<E extends keyof ServerToClientEvents>(socket: ClientSocket, event: E): Promise<Parameters<ServerToClientEvents[E]>[0]> {
  return new Promise((resolve) => {
    const loose = socket as unknown as { once(e: string, cb: (payload: never) => void): void };
    loose.once(event, resolve as (payload: never) => void);
  });
}

describe('socket transport', () => {
  it('хост → игрок → обрыв → resume', async () => {
    const host = await client();
    const hostView = once(host, 'view:host');
    const addresses = once(host, 'host:addresses');
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const code = created.data['code'] as string;
    expect((await hostView).code).toBe(code);
    expect((await addresses).joinUrl).toBe(`http://192.168.1.5:3000/join/${code}`);

    const phone = await client();
    const own = once(phone, 'view:player');
    const hostUpdate = once(host, 'view:host');
    const joined = await call(phone, 'player:join', { code: code.toLowerCase(), name: 'Аня' });
    if (!joined.ok) throw new Error('join failed');
    const { playerId, token } = joined.data as { playerId: string; token: string };
    expect((await own).me.name).toBe('Аня');
    expect((await hostUpdate).players[0]?.connected).toBe(true);

    const dropped = once(host, 'view:host');
    phone.disconnect();
    expect((await dropped).players[0]?.connected).toBe(false);

    const phone2 = await client();
    const back = once(phone2, 'view:player');
    const hostBack = once(host, 'view:host');
    const resumed = await call(phone2, 'player:resume', { code, token });
    expect(resumed).toEqual({ ok: true, data: { playerId } });
    expect((await back).me).toMatchObject({ id: playerId, name: 'Аня', connected: true });
    expect((await hostBack).players[0]?.connected).toBe(true);
  });

  it('экран получает joinUrl сразу и после смены адреса', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const screen = await client();
    const first = once(screen, 'screen:joinUrl');
    await call(screen, 'screen:join', { code: created.data['code'] });
    expect(await first).toEqual({ joinUrl: `http://192.168.1.5:3000/join/${created.data['code']}` });
    // в тестовом списке один адрес: выбор того же адреса тоже рассылает ссылку
    const again = once(screen, 'screen:joinUrl');
    await call(host, 'host:setAddress', { address: '192.168.1.5' });
    expect((await again).joinUrl).toContain('192.168.1.5');
  });

  it('невалидный payload → invalid_payload', async () => {
    const socket = await client();
    const ack = await call(socket, 'player:join', { code: 'x', name: '' });
    expect(ack).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
  });

  it('host:* и packs:* от не-хоста → forbidden', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const phone = await client();
    await call(phone, 'player:join', { code: created.data['code'], name: 'Аня' });
    for (const [event, payload] of [
      ['host:setAddress', { address: '192.168.1.5' }],
      ['host:selectPack', { packId: 'p1' }],
      ['host:removePlayer', { playerId: 'x' }],
      ['packs:list', {}],
      ['packs:delete', { packId: 'p1' }],
    ] as const) {
      expect(await call(phone, event, payload)).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    }
    expect(await call(host, 'packs:list', {})).toEqual({ ok: true, data: { packs: [] } });
  });

  it('удалённый игрок получает player:removed, его токен больше не работает', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const code = created.data['code'];
    const phone = await client();
    const joined = await call(phone, 'player:join', { code, name: 'Аня' });
    if (!joined.ok) throw new Error('join failed');
    const removed = once(phone, 'player:removed');
    expect(await call(host, 'host:removePlayer', { playerId: joined.data['playerId'] })).toEqual({ ok: true, data: {} });
    await removed;
    const again = await client();
    expect(await call(again, 'player:resume', { code, token: joined.data['token'] })).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });
  });

  it('host:resume возвращает ведущего с неверным токеном → not_found', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const other = await client();
    expect(await call(other, 'host:resume', { code: created.data['code'], hostToken: 'bad' })).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });
    const view = once(other, 'view:host');
    expect(await call(other, 'host:resume', created.data)).toEqual({ ok: true, data: {} });
    expect((await view).code).toBe(created.data['code']);
  });

  it('удалённый клиент не может быть ведущим', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    fakeAddress = '192.168.1.77';
    const remote = await client();
    const message = 'Пульт ведущего открывается на компьютере, где запущена игра.';
    expect(await call(remote, 'room:create', {})).toMatchObject({ ok: false, error: { code: 'forbidden', message } });
    expect(await call(remote, 'host:resume', created.data)).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await call(remote, 'packs:list', {})).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    // игроки и экраны с удалённых адресов работают
    expect(await call(remote, 'player:join', { code: created.data['code'], name: 'Аня' })).toMatchObject({ ok: true });
  });

  it('двойной player:join с одного сокета возвращает того же игрока', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const phone = await client();
    const [a, b] = await Promise.all([
      call(phone, 'player:join', { code: created.data['code'], name: 'Аня' }),
      call(phone, 'player:join', { code: created.data['code'], name: 'Аня' }),
    ]);
    expect(a).toMatchObject({ ok: true });
    expect(b).toEqual(a);
    expect(rooms.hostView(created.data['code'] as string).players).toHaveLength(1);
  });

  it('игра по сокетам: start → pick → buzz; права на игровые события', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const code = created.data['code'];
    const phone = await client();
    const joined = await call(phone, 'player:join', { code, name: 'Аня' });
    if (!joined.ok) throw new Error('join failed');
    const spectator = await client();
    await call(spectator, 'spectator:join', { code, name: 'Зритель' });

    // права
    expect(await call(host, 'player:buzz', {})).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await call(host, 'player:pick', { themeIndex: 0, questionIndex: 0 })).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await call(spectator, 'player:buzz', {})).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await call(phone, 'host:action', { type: 'next' })).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await call(spectator, 'host:action', { type: 'next' })).toMatchObject({ ok: false, error: { code: 'forbidden' } });

    // ошибки правил идут ack-ошибкой с кодом
    expect(await call(host, 'host:action', { type: 'start' })).toMatchObject({ ok: false, error: { code: 'no_pack' } });
    expect(await call(host, 'host:selectPack', { packId: 'p1' })).toEqual({ ok: true, data: {} });
    expect(await call(host, 'host:action', { type: 'start' })).toEqual({ ok: true, data: {} });
    expect(await call(host, 'host:action', { type: 'next' })).toEqual({ ok: true, data: {} });

    expect(await call(phone, 'player:pick', { themeIndex: 0, questionIndex: 0 })).toEqual({ ok: true, data: {} });
    expect(rooms.playerView(code as string, joined.data['playerId'] as string).phase.kind).toBe('question');
    expect(await call(phone, 'player:buzz', {})).toMatchObject({ ok: true });
    expect(await call(host, 'host:action', { type: 'openButtons' })).toEqual({ ok: true, data: {} });
    // нажал до открытия кнопок — штраф, ошибка правил приходит с кодом
    expect(await call(phone, 'player:buzz', {})).toMatchObject({ ok: false, error: { code: 'false_start' } });
    expect(await call(phone, 'player:pick', { themeIndex: 0, questionIndex: 0 })).toMatchObject({ ok: false });
  });
});
