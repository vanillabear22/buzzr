import { describe, expect, it, vi } from 'vitest';
import { createLobby, MAX_PLAYERS, type HostView, type PlayerView, type RoomCode, type ScreenView, type SpectatorView } from '../../shared/game/index.ts';
import { AppError, type HostAddresses, type PackSummary } from '../../shared/protocol/index.ts';
import type { Broadcaster, PackLibrary, RoomSave, SaveStore } from './ports.ts';
import { RoomService, type RoomRandom } from './RoomService.ts';

class FakeBroadcaster implements Broadcaster {
  host: HostView[] = [];
  screens: ScreenView[] = [];
  spectators: SpectatorView[] = [];
  players: { playerId: string; view: PlayerView }[] = [];
  addresses: HostAddresses[] = [];
  removed: string[] = [];
  joinUrls: string[] = [];
  sendToHost = (_code: RoomCode, view: HostView) => void this.host.push(view);
  sendToScreens = (_code: RoomCode, view: ScreenView) => void this.screens.push(view);
  sendToPlayer = (_code: RoomCode, playerId: string, view: PlayerView) => void this.players.push({ playerId, view });
  sendToSpectators = (_code: RoomCode, view: SpectatorView) => void this.spectators.push(view);
  sendAddressesToHost = (_code: RoomCode, addresses: HostAddresses) => void this.addresses.push(addresses);
  sendJoinUrlToScreens = (_code: RoomCode, joinUrl: string) => void this.joinUrls.push(joinUrl);
  notifyPlayerRemoved = (_code: RoomCode, playerId: string) => void this.removed.push(playerId);
  clear() {
    this.host = [];
    this.screens = [];
    this.spectators = [];
    this.players = [];
  }
}

class FakeSaves implements SaveStore {
  data = new Map<string, RoomSave>();
  fail = false;
  save = (code: RoomCode, data: RoomSave) => {
    if (this.fail) return Promise.reject(new Error('disk'));
    this.data.set(code, structuredClone(data));
    return Promise.resolve();
  };
  loadAll = () => Promise.resolve([...this.data.values()]);
  remove = (code: RoomCode) => {
    this.data.delete(code);
    return Promise.resolve();
  };
}

function summary(id: string): PackSummary {
  return { id, name: `Пакет ${id}`, rounds: 1, questions: 1, mediaCount: 0, sizeBytes: 1, importedAt: '2026-01-01T00:00:00.000Z', sourceVersion: 5, warnings: 0 };
}

function fakePacks(ids: string[]): PackLibrary & { removed: string[] } {
  const removed: string[] = [];
  return {
    removed,
    list: () => Promise.resolve(ids.map(summary)),
    get: (id) => Promise.resolve(ids.includes(id) ? { summary: summary(id), pack: {} as never } : null),
    remove: (id) => {
      removed.push(id);
      return Promise.resolve(ids.includes(id));
    },
    importSiq: () => Promise.reject(new Error('not used')),
  };
}

function setup(saves = new FakeSaves()) {
  const broadcaster = new FakeBroadcaster();
  const packs = fakePacks(['p1', 'p2']);
  let n = 0;
  const random: RoomRandom = { int: (max) => (n++ * 7) % max, token: () => `tok${n++}` };
  const logger = { error: vi.fn() };
  const build = () =>
    new RoomService({
      broadcaster,
      packs,
      saves,
      now: () => 1000,
      random,
      addresses: () => [
        { address: '192.168.1.5', interfaceName: 'Wi-Fi' },
        { address: '10.0.0.2', interfaceName: 'Eth' },
      ],
      publicPort: 3000,
      logger,
    });
  return { rooms: build(), build, broadcaster, packs, saves, logger };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function codeOf(error: unknown): string | undefined {
  return error instanceof AppError ? error.code : undefined;
}

describe('RoomService', () => {
  it('createRoom даёт код из алфавита, уникальный hostToken и ссылку входа', () => {
    const { rooms } = setup();
    const a = rooms.createRoom();
    const b = rooms.createRoom();
    expect(a.code).toMatch(/^[A-HJKMN-Z]{4}$/);
    expect(a.code).not.toBe(b.code);
    expect(a.hostToken).not.toBe(b.hostToken);
    expect(rooms.hostAddresses(a.code).joinUrl).toBe(`http://192.168.1.5:3000/join/${a.code}`);
  });

  it('isHostToken узнаёт токены ведущих', () => {
    const { rooms } = setup();
    const { hostToken } = rooms.createRoom();
    expect(rooms.isHostToken(hostToken)).toBe(true);
    expect(rooms.isHostToken('wrong')).toBe(false);
  });

  it('вход игрока рассылает view всем ролям', () => {
    const { rooms, broadcaster } = setup();
    const { code } = rooms.createRoom();
    rooms.joinSpectator(code, 'Зритель');
    broadcaster.clear();
    const { playerId } = rooms.joinPlayer(code, 'Аня');
    expect(broadcaster.host.at(-1)?.players.map((p) => p.name)).toEqual(['Аня']);
    expect(broadcaster.screens.at(-1)?.players).toHaveLength(1);
    expect(broadcaster.spectators.at(-1)?.players).toHaveLength(1);
    expect(broadcaster.players.at(-1)).toMatchObject({ playerId, view: { me: { name: 'Аня' } } });
  });

  it('9-й игрок получает room_full, зритель после этого входит', () => {
    const { rooms } = setup();
    const { code } = rooms.createRoom();
    for (let i = 0; i < MAX_PLAYERS; i++) rooms.joinPlayer(code, `И${i}`);
    expect(() => rooms.joinPlayer(code, 'Лишний')).toThrowError(expect.objectContaining({ code: 'room_full' }));
    expect(() => rooms.joinSpectator(code, 'Лишний')).not.toThrow();
    expect(rooms.hostView(code).spectators).toHaveLength(1);
  });

  it('неизвестная комната → not_found', () => {
    const { rooms } = setup();
    expect(() => rooms.joinScreen('ZZZZ')).toThrowError(expect.objectContaining({ code: 'not_found' }));
    expect(() => rooms.joinPlayer('ZZZZ', 'x')).toThrowError(expect.objectContaining({ code: 'not_found' }));
  });

  it('resume по токену возвращает того же игрока с цветом и счётом', () => {
    const { rooms } = setup();
    const { code } = rooms.createRoom();
    rooms.joinPlayer(code, 'Аня');
    const { playerId, token } = rooms.joinPlayer(code, 'Боря');
    const before = rooms.playerView(code, playerId).me;
    rooms.disconnect({ code, role: 'player', id: playerId });
    expect(rooms.playerView(code, playerId).me.connected).toBe(false);
    expect(rooms.resumePlayer(code, token)).toEqual({ playerId });
    const after = rooms.playerView(code, playerId).me;
    expect(after).toEqual({ ...before, connected: true });
  });

  it('неверный токен и токен удалённого игрока не работают', () => {
    const { rooms, broadcaster } = setup();
    const { code } = rooms.createRoom();
    const { playerId, token } = rooms.joinPlayer(code, 'Аня');
    expect(() => rooms.resumePlayer(code, 'bad')).toThrowError(expect.objectContaining({ code: 'not_found' }));
    rooms.removePlayer(code, playerId);
    expect(broadcaster.removed).toEqual([playerId]);
    expect(() => rooms.resumePlayer(code, token)).toThrowError(expect.objectContaining({ code: 'not_found' }));
    expect(rooms.hostView(code).players).toEqual([]);
  });

  it('игрок с двух вкладок отключается, только когда закрылась последняя', () => {
    const { rooms } = setup();
    const { code } = rooms.createRoom();
    const { playerId, token } = rooms.joinPlayer(code, 'Аня');
    rooms.resumePlayer(code, token);
    rooms.disconnect({ code, role: 'player', id: playerId });
    expect(rooms.playerView(code, playerId).me.connected).toBe(true);
    rooms.disconnect({ code, role: 'player', id: playerId });
    expect(rooms.playerView(code, playerId).me.connected).toBe(false);
  });

  it('зритель удаляется, когда закрылся последний сокет, и не задваивается при повторном входе', () => {
    const { rooms, broadcaster } = setup();
    const { code } = rooms.createRoom();
    const { spectatorId } = rooms.joinSpectator(code, 'Зритель');
    expect(rooms.screenView(code).spectatorCount).toBe(1);
    rooms.disconnect({ code, role: 'spectator', id: spectatorId });
    expect(rooms.hostView(code).spectators).toEqual([]);
    expect(broadcaster.screens.at(-1)?.spectatorCount).toBe(0);
    rooms.joinSpectator(code, 'Зритель');
    expect(rooms.screenView(code).spectatorCount).toBe(1);
  });

  it('resumeHost проверяет токен', () => {
    const { rooms } = setup();
    const { code, hostToken } = rooms.createRoom();
    expect(() => rooms.resumeHost(code, hostToken)).not.toThrow();
    expect(() => rooms.resumeHost(code, 'bad')).toThrowError(expect.objectContaining({ code: 'not_found' }));
  });

  it('setAddress принимает только адрес из списка и шлёт его хосту', () => {
    const { rooms, broadcaster } = setup();
    const { code } = rooms.createRoom();
    rooms.setAddress(code, '10.0.0.2');
    expect(broadcaster.addresses.at(-1)?.joinUrl).toBe(`http://10.0.0.2:3000/join/${code}`);
    expect(broadcaster.joinUrls).toEqual([`http://10.0.0.2:3000/join/${code}`]);
    expect(rooms.joinUrl(code)).toBe(`http://10.0.0.2:3000/join/${code}`);
    expect(() => rooms.setAddress(code, '1.2.3.4')).toThrowError(expect.objectContaining({ code: 'not_found' }));
  });

  it('selectPack берёт пакет из библиотеки; неизвестный → not_found', async () => {
    const { rooms, broadcaster } = setup();
    const { code } = rooms.createRoom();
    await rooms.selectPack(code, 'p1');
    expect(broadcaster.screens.at(-1)?.pack).toEqual({ id: 'p1', name: 'Пакет p1' });
    await expect(rooms.selectPack(code, 'nope')).rejects.toSatisfy((e) => codeOf(e) === 'not_found');
  });

  it('пакет в комнате без подключённого ведущего не блокирует удаление', async () => {
    const { rooms } = setup();
    const { code, hostToken } = rooms.createRoom();
    await rooms.selectPack(code, 'p1');
    rooms.disconnect({ code, role: 'host' });
    await expect(rooms.deletePack('p1')).resolves.toBeUndefined();
    rooms.resumeHost(code, hostToken);
    await rooms.selectPack(code, 'p1');
    await expect(rooms.deletePack('p1')).rejects.toSatisfy((e) => codeOf(e) === 'pack_in_use');
  });

  it('playerToken возвращает токен игрока', () => {
    const { rooms } = setup();
    const { code } = rooms.createRoom();
    const { playerId, token } = rooms.joinPlayer(code, 'Аня');
    expect(rooms.playerToken(code, playerId)).toBe(token);
  });

  it('deletePack выбранного пакета → pack_in_use, свободного удаляет', async () => {
    const { rooms, packs } = setup();
    const { code } = rooms.createRoom();
    await rooms.selectPack(code, 'p1');
    await expect(rooms.deletePack('p1')).rejects.toSatisfy((e) => codeOf(e) === 'pack_in_use');
    expect(packs.removed).toEqual([]);
    await rooms.deletePack('p2');
    expect(packs.removed).toEqual(['p2']);
    await expect(rooms.deletePack('zzz')).rejects.toSatisfy((e) => codeOf(e) === 'not_found');
  });

  it('сохраняет состояние с токенами и переживает ошибку записи', async () => {
    const saves = new FakeSaves();
    const { rooms, logger } = setup(saves);
    const { code, hostToken } = rooms.createRoom();
    const { token, playerId } = rooms.joinPlayer(code, 'Аня');
    await flush();
    expect(saves.data.get(code)).toMatchObject({ hostToken, playerTokens: { [token]: playerId } });
    saves.fail = true;
    expect(() => rooms.joinPlayer(code, 'Боря')).not.toThrow();
    await flush();
    expect(logger.error).toHaveBeenCalled();
  });

  it('restore: комнаты возвращаются, участники отключены, токены работают', async () => {
    const saves = new FakeSaves();
    const first = setup(saves);
    const { code, hostToken } = first.rooms.createRoom();
    const { token, playerId } = first.rooms.joinPlayer(code, 'Аня');
    first.rooms.joinSpectator(code, 'Зритель');
    await flush();

    const second = setup(saves);
    await second.rooms.restore();
    expect(second.rooms.isHostToken(hostToken)).toBe(true);
    expect(second.rooms.hostView(code).players[0]?.connected).toBe(false);
    expect(second.rooms.hostView(code).spectators).toEqual([]);
    expect(() => second.rooms.resumeHost(code, hostToken)).not.toThrow();
    expect(second.rooms.resumePlayer(code, token)).toEqual({ playerId });
    expect(second.rooms.playerView(code, playerId).me).toMatchObject({ name: 'Аня', connected: true });
  });

  it('createLobby-состояние из сохранения не ломает restore пустой комнаты', async () => {
    const saves = new FakeSaves();
    saves.data.set('ABCD', { state: createLobby('ABCD'), hostToken: 'h', playerTokens: {} });
    const { rooms } = setup(saves);
    await rooms.restore();
    expect(rooms.isHostToken('h')).toBe(true);
  });
});
