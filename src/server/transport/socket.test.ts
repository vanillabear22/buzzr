import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ack, ClientToServerEvents, ServerToClientEvents } from '../../shared/protocol/index.ts';
import { samplePack } from '../../shared/game/testing.ts';
import type { PackLibrary } from '../services/ports.ts';
import { HostVoice } from '../services/ai/HostVoice.ts';
import { RoomService, cryptoRandom, realScheduler } from '../services/RoomService.ts';
import { SocketBroadcaster } from './broadcaster.ts';
import { registerSocket, type SocketData } from './socket.ts';
import type { TypedServer } from './handle.ts';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let http: HttpServer;
let io: TypedServer<SocketData>;
let rooms: RoomService;
let voice: HostVoice;
let fakeAddress: string | null = null;
let url: string;
const clients: ClientSocket[] = [];

const packSummary = { id: 'p1', name: 'Пакет', rounds: 1, questions: 1, mediaCount: 0, sizeBytes: 1, importedAt: '2026-01-01T00:00:00.000Z', sourceVersion: 5 as const, warnings: 0 };
const report = { sourceVersion: 5 as const, stats: { rounds: 1, themes: 1, questions: 1, media: 0 }, warnings: [] };
const packs: PackLibrary = {
  info: () => Promise.resolve({ summary: packSummary, report, authors: [], sources: [], tags: [], rounds: [] }),
  get: (id) =>
    Promise.resolve(
      id === 'p1'
        ? {
            summary: packSummary,
            pack: samplePack(),
            media: {},
          }
        : null,
    ),
  remove: () => Promise.resolve(false),
  importSiq: () => Promise.resolve({ summary: packSummary, report }),
  importDraft: () => Promise.resolve({ summary: packSummary, report }),
};

beforeEach(async () => {
  const broadcaster = new SocketBroadcaster();
  const logger = { error: vi.fn() };
  rooms = new RoomService({
    broadcaster,
    packs,
    now: Date.now,
    random: cryptoRandom,
    scheduler: realScheduler,
    addresses: () => [{ address: '192.168.1.5', interfaceName: 'Wi-Fi' }],
    publicPort: 3000,
    logger,
    aiReady: () => true,
  });
  voice = new HostVoice({
    ai: { ask: () => new Promise(() => {}) }, control: rooms, stage: broadcaster, scheduler: realScheduler, random: () => 0, logger,
  });
  rooms.observe(voice);
  http = createServer();
  fakeAddress = null;
  io = registerSocket(http, { rooms, voice, logger, broadcaster, allowRemoteHost: false });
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
  it('clock:sync отвечает временем сервера без входа в комнату', async () => {
    vi.spyOn(rooms, 'now').mockReturnValue(123_456);
    expect(await call(await client(), 'clock:sync', {})).toEqual({ ok: true, data: { serverNow: 123_456 } });
  });

  it('вход пульта (создание и возврат) и его закрытие доходят до RoomService', async () => {
    const entered = vi.spyOn(rooms, 'hostEntered');
    const left = vi.spyOn(rooms, 'disconnect');
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const code = created.data['code'];
    expect(entered).toHaveBeenLastCalledWith(code);
    const again = await client();
    expect(await call(again, 'host:resume', { code, hostToken: created.data['hostToken'] })).toMatchObject({ ok: true });
    expect(entered).toHaveBeenCalledTimes(2);
    const closed = new Promise<void>((resolve) => left.mockImplementationOnce((who) => {
      expect(who).toMatchObject({ code, role: 'host' });
      resolve();
    }));
    // прежний пульт уже вытеснен: закрытие считается по активному
    again.disconnect();
    await closed;
  });

  it('два игрока с телефонов проходят финал и снова оказываются в лобби', async () => {
    const host = await client();
    const screen = await client();
    const first = await client();
    const second = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const code = created.data['code'];
    await call(screen, 'screen:join', { code });
    const joined = await Promise.all([call(first, 'player:join', { code, name: 'Аня' }), call(second, 'player:join', { code, name: 'Вера' })]);
    const ids = joined.map(ack => {
      if (!ack.ok) throw new Error('join failed');
      return ack.data['playerId'];
    });
    const hostAction = async (payload: unknown) => expect(await call(host, 'host:action', payload)).toMatchObject({ ok: true });
    await rooms.replacePack(String(created.data['hostToken']), new Uint8Array());
    await hostAction({ type: 'start' });
    for (const playerId of ids) await hostAction({ type: 'adjustScore', playerId, score: 100 });
    await hostAction({ type: 'skipRound' });
    const stake = { type: 'groupStake', amount: 25 };
    expect(await call(screen, 'player:action', stake)).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await call(first, 'player:action', { ...stake, playerId: ids[1] })).toMatchObject({ ok: true });
    expect(rooms.screenView(code as string).phase).toMatchObject({ submitted: { stakes: [ids[0]] } });
    expect(await call(second, 'player:action', stake)).toMatchObject({ ok: true });
    expect(await call(first, 'player:action', { type: 'groupAnswer', text: 'Один' })).toMatchObject({ ok: true });
    expect(await call(second, 'player:action', { type: 'groupAnswer', text: 'Два' })).toMatchObject({ ok: true });
    for (const playerId of ids) await hostAction({ type: 'groupJudge', playerId, correct: true });
    for (let i = 0; i <= ids.length; i++) await hostAction({ type: 'next' });
    expect(rooms.screenView(code as string).players.map(p => p.score)).toEqual([125, 125]);
    expect(await call(first, 'player:action', { type: 'rate', stars: 5 })).toMatchObject({ ok: true });
    await hostAction({ type: 'rate', stars: 3 });
    expect(rooms.hostView(code as string).rating).toEqual({ mine: 3, count: 2, average: 4 });
    await hostAction({ type: 'playAgain' });
    expect(rooms.hostView(code as string).phase.kind).toBe('lobby');
  });
  it('сообщение ведущему: видно на экране, пауза и права проверяет сервер', async () => {
    const [host, screen, phone] = [await client(), await client(), await client()];
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const code = String(created.data['code']);
    await call(screen, 'screen:join', { code });
    const joined = await call(phone, 'player:join', { code, name: 'Аня' });
    if (!joined.ok) throw new Error('join failed');
    const say = (socket: ClientSocket, text: string) => call(socket, 'player:say', { text });
    await rooms.replacePack(String(created.data['hostToken']), new Uint8Array());
    await call(host, 'host:action', { type: 'start' });
    expect(await say(phone, 'привет')).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
    await call(host, 'host:action', { type: 'setHostMode', mode: 'auto' });
    expect(await say(screen, 'привет')).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    for (const text of ['   ', 'я'.repeat(201)]) expect(await say(phone, text)).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
    const message = once(screen, 'screen:message');
    expect(await say(phone, ' привет ')).toMatchObject({ ok: true });
    expect(await message).toEqual({ from: joined.data['playerId'], text: 'привет' });
    expect(await say(phone, 'ау')).toMatchObject({ ok: false, error: { code: 'too_many_requests' } });
  });

  it('передача кота проверяет ход по подключённому игроку, ведущий может выбрать цену за получателя', async () => {
    const original = packs.get;
    const library = vi.spyOn(packs, 'get').mockImplementation(async id => {
      const entry = await original(id);
      const q = entry?.pack.rounds[0]?.themes[0]?.questions[0];
      if (q) Object.assign(q, { type: 'secret', priceRange: { min: 10, max: 30, step: 10 } });
      return entry;
    });
    try {
      const host = await client();
      const created = await call(host, 'room:create', {});
      if (!created.ok) throw new Error('create failed');
      const code = String(created.data['code']);
      const players = new Map<string, ClientSocket>();
      for (const name of ['Аня', 'Вера']) {
        const phone = await client();
        const ack = await call(phone, 'player:join', { code, name });
        if (!ack.ok) throw new Error('join failed');
        players.set(String(ack.data['playerId']), phone);
      }
      await rooms.replacePack(String(created.data['hostToken']), new Uint8Array());
      await call(host, 'host:action', { type: 'start' });
      await call(host, 'host:action', { type: 'next' });
      await call(host, 'host:action', { type: 'pick', themeIndex: 0, questionIndex: 0 });
      const phase = rooms.hostView(code).phase;
      if (phase.kind !== 'question' || !phase.chooserId) throw new Error('expected question');
      const chooser = players.get(phase.chooserId);
      const recipient = [...players].find(([id]) => id !== phase.chooserId);
      if (!chooser || !recipient) throw new Error('expected two players');
      const [targetId, other] = recipient;
      const give = { type: 'giveSecret', targetId, by: phase.chooserId };
      expect(await call(other, 'player:action', give)).toMatchObject({ ok: false, error: { code: 'not_your_turn' } });
      expect(await call(chooser, 'player:action', give)).toMatchObject({ ok: true });
      expect(await call(host, 'host:action', { type: 'choosePrice', price: 20 })).toMatchObject({ ok: true });
      expect(rooms.screenView(code).phase).toMatchObject({ solo: { playerId: targetId, win: 20 } });
    } finally { library.mockRestore(); }
  });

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

  it('медиа-команды получают экраны своей комнаты, а ведущий получает прогресс первого экрана', async () => {
    const [host, screen, secondScreen, phone, otherHost, otherScreen] = await Promise.all([
      client(), client(), client(), client(), client(), client(),
    ]);
    const created = await call(host, 'room:create', {});
    const otherRoom = await call(otherHost, 'room:create', {});
    if (!created.ok || !otherRoom.ok) throw new Error('Комнаты не созданы');
    const code = String(created.data['code']);
    const otherCode = String(otherRoom.data['code']);
    await call(screen, 'screen:join', { code });
    await call(secondScreen, 'screen:join', { code });
    await call(otherScreen, 'screen:join', { code: otherCode });
    await call(phone, 'player:join', { code, name: 'Аня' });
    await rooms.replacePack(String(created.data['hostToken']), new Uint8Array());
    await call(host, 'host:action', { type: 'start' });
    await call(host, 'host:action', { type: 'next' });
    await call(host, 'host:action', { type: 'pick', themeIndex: 0, questionIndex: 0 });
    await call(host, 'host:action', { type: 'reveal' });
    const context = rooms.screenView(code).mediaContext;
    if (!context) throw new Error('В ответе ожидается аудио');

    const command = { type: 'pause', context, index: 1 };
    const status = { context, index: 1, position: 0.5, duration: 3, volume: 1, state: 'paused' };
    const ok = { ok: true, data: {} };
    const forbidden = { ok: false, error: { code: 'forbidden' } };
    expect(await call(screen, 'host:mediaCommand', command)).toEqual(forbidden);
    expect(await call(host, 'screen:mediaStatus', status)).toEqual(forbidden);
    expect(await call(phone, 'screen:mediaStatus', status)).toEqual(forbidden);
    expect(await call(otherScreen, 'screen:mediaStatus', status)).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });

    const unexpectedCommand = vi.fn();
    phone.on('screen:mediaCommand', unexpectedCommand);
    otherScreen.on('screen:mediaCommand', unexpectedCommand);
    const firstCommand = once(screen, 'screen:mediaCommand');
    const secondCommand = once(secondScreen, 'screen:mediaCommand');
    expect(await call(host, 'host:mediaCommand', command)).toEqual(ok);
    expect(await Promise.all([firstCommand, secondCommand])).toEqual([command, command]);
    await Promise.all([call(otherScreen, 'screen:packPreview', {}), call(phone, 'host:packInfo', {})]);
    expect(unexpectedCommand).not.toHaveBeenCalled();

    const hostProgress = vi.fn();
    const otherProgress = vi.fn();
    host.on('host:mediaStatus', hostProgress);
    otherHost.on('host:mediaStatus', otherProgress);
    expect(await call(secondScreen, 'screen:mediaStatus', { ...status, position: 2 })).toEqual(ok);
    const progress = once(host, 'host:mediaStatus');
    expect(await call(screen, 'screen:mediaStatus', status)).toEqual(ok);
    expect(await progress).toEqual(status);
    expect(hostProgress.mock.calls).toEqual([[status]]);
    await call(otherHost, 'host:packInfo', {});
    expect(otherProgress).not.toHaveBeenCalled();

    const firstScreen = io.sockets.sockets.get(screen.id ?? '');
    if (!firstScreen) throw new Error('Первый экран должен быть подключён');
    const disconnected = new Promise<void>((resolve) => firstScreen.once('disconnect', () => resolve()));
    screen.disconnect();
    await disconnected;
    const backupProgress = once(host, 'host:mediaStatus');
    expect(await call(secondScreen, 'screen:mediaStatus', { ...status, position: 2 })).toEqual(ok);
    expect(await backupProgress).toEqual({ ...status, position: 2 });
  });

  it('при автоведущем «Это я» возвращает место сразу: старый токен отозван, подключённого не занять', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const code = created.data['code'] as string;
    const phone = await client();
    const joined = await call(phone, 'player:join', { code, name: 'Аня' });
    if (!joined.ok) throw new Error('join failed');
    const { playerId, token } = joined.data;
    expect(await call(host, 'host:action', { type: 'setHostMode', mode: 'auto' })).toMatchObject({ ok: true });

    const other = await client();
    expect(await call(other, 'player:claim', { code, playerId })).toMatchObject({ ok: false, error: { code: 'player_connected' } });
    phone.disconnect();
    await vi.waitFor(() => expect(rooms.hostView(code).players[0]?.connected).toBe(false));
    const claimed = once(other, 'player:claimed');
    expect(await call(other, 'player:claim', { code, playerId })).toMatchObject({ ok: true });
    const session = await claimed;
    expect(session.playerId).toBe(playerId);
    expect(await call(await client(), 'player:resume', { code, token })).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(await call(other, 'player:resume', { code, token: session.token })).toMatchObject({ ok: true });
    expect(rooms.hostView(code).claims).toEqual([]);
  });

  it('невалидный payload → invalid_payload', async () => {
    const socket = await client();
    const ack = await call(socket, 'player:join', { code: 'x', name: '' });
    expect(ack).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
  });

  it('host:* от не-хоста → forbidden', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const phone = await client();
    await call(phone, 'player:join', { code: created.data['code'], name: 'Аня' });
    for (const [event, payload] of [
      ['host:setAddress', { address: '192.168.1.5' }],
      ['host:packInfo', {}],
      ['screen:packPreview', {}],
      ['host:removePlayer', { playerId: 'x' }],
      ['host:history', {}],
      ['host:historyGame', { id: 'g1' }],
      ['host:deleteHistoryGame', { id: 'g1' }],
      ['host:clearHistory', {}],
    ] as const) {
      expect(await call(phone, event, payload)).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    }
    expect(await call(host, 'host:packInfo', {})).toEqual({ ok: true, data: { pack: null } });
    expect(await call(host, 'host:history', {})).toEqual({ ok: true, data: { games: [] } });
    expect(await call(host, 'host:historyGame', { id: 'g1' })).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(await call(host, 'host:deleteHistoryGame', { id: '../x' })).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
    await rooms.replacePack(String(created.data['hostToken']), new Uint8Array());
    expect(await call(host, 'host:packInfo', {})).toMatchObject({ ok: true, data: { pack: { summary: packSummary } } });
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

  it('player:leave: в лобби игрок выходит и входит с другим именем, в игре — player_connected', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const code = String(created.data['code']);
    expect(await call(host, 'player:leave', {})).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    const phone = await client();
    const joined = await call(phone, 'player:join', { code, name: 'Оян' });
    if (!joined.ok) throw new Error('join failed');
    expect(await call(phone, 'player:leave', {})).toEqual({ ok: true, data: {} });
    expect(await call(phone, 'player:resume', { code, token: joined.data['token'] })).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(await call(phone, 'player:join', { code, name: 'Аня' })).toMatchObject({ ok: true });
    expect(rooms.hostView(code).players.map((player) => player.name)).toEqual(['Аня']);

    await rooms.replacePack(String(created.data['hostToken']), new Uint8Array());
    expect(await call(host, 'host:action', { type: 'start' })).toMatchObject({ ok: true });
    expect(await call(phone, 'player:leave', {})).toMatchObject({ ok: false, error: { code: 'player_connected' } });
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

  it('активен последний пульт: прежний получает host:replaced и forbidden', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const replaced = once(host, 'host:replaced');
    const other = await client();
    expect(await call(other, 'host:resume', created.data)).toMatchObject({ ok: true });
    await replaced;
    expect(await call(host, 'host:packInfo', {})).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await call(other, 'host:packInfo', {})).toMatchObject({ ok: true });
    expect(rooms.hostView(created.data['code'] as string).hostConnected).toBe(true);
  });

  it('host:listRooms и host:takeOver: новый токен, прежний пульт вытеснен, старый токен не действует', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    const code = created.data['code'];
    const lost = await client();
    expect(await call(lost, 'host:listRooms', {})).toMatchObject({
      ok: true, data: { rooms: [{ code, packName: null, phase: 'lobby', players: 0, hostConnected: true }] },
    });
    const replaced = once(host, 'host:replaced');
    const taken = await call(lost, 'host:takeOver', { code });
    expect(taken).toMatchObject({ ok: true, data: { code } });
    await replaced;
    expect(await call(host, 'host:resume', created.data)).toMatchObject({ ok: false, error: { code: 'not_found' } });
    fakeAddress = '192.168.1.5';
    const remote = await client();
    expect(await call(remote, 'host:listRooms', {})).toMatchObject({ ok: false, error: { code: 'host_not_local' } });
  });

  it('удалённый клиент не может быть ведущим', async () => {
    const host = await client();
    const created = await call(host, 'room:create', {});
    if (!created.ok) throw new Error('create failed');
    fakeAddress = '192.168.1.77';
    const remote = await client();
    expect(await call(remote, 'room:create', {})).toMatchObject({ ok: false, error: { code: 'host_not_local' } });
    expect(await call(remote, 'host:resume', created.data)).toMatchObject({ ok: false, error: { code: 'host_not_local' } });
    expect(await call(remote, 'host:packInfo', {})).toMatchObject({ ok: false, error: { code: 'host_not_local' } });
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
    const stranger = await client();

    // права
    expect(await call(host, 'player:buzz', {})).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await call(stranger, 'player:buzz', {})).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await call(phone, 'host:action', { type: 'next' })).toMatchObject({ ok: false, error: { code: 'forbidden' } });
    expect(await call(stranger, 'host:action', { type: 'next' })).toMatchObject({ ok: false, error: { code: 'forbidden' } });

    // ошибки правил идут ack-ошибкой с кодом
    expect(await call(host, 'host:action', { type: 'start' })).toMatchObject({ ok: false, error: { code: 'no_pack' } });
    await rooms.replacePack(String(created.data['hostToken']), new Uint8Array());
    expect(await call(host, 'host:action', { type: 'start' })).toEqual({ ok: true, data: {} });
    expect(await call(host, 'host:action', { type: 'next' })).toEqual({ ok: true, data: {} });

    expect(await call(host, 'host:action', { type: 'pick', themeIndex: 0, questionIndex: 0 })).toEqual({ ok: true, data: {} });
    expect(rooms.playerView(code as string, joined.data['playerId'] as string).phase.kind).toBe('question');
    expect(await call(phone, 'player:buzz', {})).toMatchObject({ ok: true });
    expect(await call(host, 'host:action', { type: 'openButtons' })).toEqual({ ok: true, data: {} });
    expect(await call(phone, 'player:buzz', {})).toMatchObject({ ok: true });
    // ошибка правил приходит с кодом
    expect(await call(phone, 'player:buzz', {})).toMatchObject({ ok: false, error: { code: 'cannot_buzz' } });
  });
});
