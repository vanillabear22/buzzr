import { describe, expect, it, vi } from 'vitest';
import { BUZZ_TIMEOUT_MS, createLobby, MAX_PLAYERS, type HostView, type PlayerView, type RoomCode, type ScreenView, type SpectatorView } from '../../shared/game/index.ts';
import { AppError, type HostAddresses, type PackSummary } from '../../shared/protocol/index.ts';
import type { Broadcaster, PackLibrary, RoomSave, SaveStore, Scheduler } from './ports.ts';
import { samplePack } from '../../shared/game/testing.ts';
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
  expiredPackIds: string[] = [];
  fail = false;
  save = (code: RoomCode, data: RoomSave) => {
    if (this.fail) return Promise.reject(new Error('disk'));
    this.data.set(code, structuredClone(data));
    return Promise.resolve();
  };
  loadAll = () => Promise.resolve({ active: [...this.data.values()], expiredPackIds: this.expiredPackIds });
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
  const report = { sourceVersion: 5 as const, stats: { rounds: 1, themes: 1, questions: 1, media: 0 }, warnings: [] };
  return {
    removed,
    info: (id) => Promise.resolve(ids.includes(id) ? { summary: summary(id), report, authors: [], tags: [], rounds: [] } : null),
    get: (id) => Promise.resolve(ids.includes(id) ? { summary: summary(id), pack: samplePack() } : null),
    remove: (id) => {
      removed.push(id);
      return Promise.resolve(ids.includes(id));
    },
    importSiq: (bytes) => {
      const id = `p${bytes[0]}`;
      if (!ids.includes(id)) return Promise.reject(new Error('invalid package'));
      return Promise.resolve({ summary: summary(id), report });
    },
  };
}

/** Фейковое время: `advance` двигает часы и запускает сработавшие таймеры по порядку. */
class FakeClock implements Scheduler {
  time = 1000;
  private nextId = 1;
  private tasks = new Map<number, { at: number; fn: () => void }>();
  now = () => this.time;
  get pending(): number {
    return this.tasks.size;
  }
  setTimeout(fn: () => void, ms: number): number {
    const id = this.nextId++;
    this.tasks.set(id, { at: this.time + ms, fn });
    return id;
  }
  clearTimeout(handle: unknown): void {
    this.tasks.delete(handle as number);
  }
  /** Запускает все таймеры, не двигая время. */
  fireAll(): void {
    for (const [id, task] of [...this.tasks]) {
      this.tasks.delete(id);
      task.fn();
    }
  }
  advance(ms: number): void {
    const target = this.time + ms;
    for (;;) {
      const due = [...this.tasks.entries()].filter(([, task]) => task.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.tasks.delete(due[0]);
      this.time = Math.max(this.time, due[1].at);
      due[1].fn();
    }
    this.time = target;
  }
}

function setup(saves = new FakeSaves(), clock = new FakeClock()) {
  const broadcaster = new FakeBroadcaster();
  const packs = fakePacks(['p1', 'p2']);
  let n = 0;
  const random: RoomRandom = { int: (max) => (n++ * 7) % max, token: () => `tok${n++}`, fraction: () => 0 };
  const logger = { error: vi.fn() };
  const build = () =>
    new RoomService({
      broadcaster,
      packs,
      saves,
      now: clock.now,
      random,
      scheduler: clock,
      addresses: () => [
        { address: '192.168.1.5', interfaceName: 'Wi-Fi' },
        { address: '10.0.0.2', interfaceName: 'Eth' },
      ],
      publicPort: 3000,
      logger,
    });
  return { rooms: build(), build, broadcaster, packs, saves, logger, clock };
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

  it('загрузка выбирает пакет для комнаты, ошибка импорта сохраняет прежний', async () => {
    const { rooms, broadcaster, packs } = setup();
    const { code, hostToken } = rooms.createRoom();
    expect(await rooms.packInfo(code)).toBeNull();
    await rooms.replacePack(hostToken, Uint8Array.of(1));
    expect(broadcaster.screens.at(-1)?.pack).toEqual({ id: 'p1', name: 'Пакет p1' });
    await expect(rooms.replacePack(hostToken, Uint8Array.of(0))).rejects.toThrow('invalid package');
    expect(await rooms.packInfo(code)).toMatchObject({ summary: { id: 'p1' } });
    await rooms.replacePack(hostToken, Uint8Array.of(2));
    expect(await rooms.packInfo(code)).toMatchObject({ summary: { id: 'p2' } });
    expect(packs.removed).toEqual(['p1']);
  });

  it('замена не удаляет пакет другой сохранённой комнаты', async () => {
    const { rooms, packs, saves } = setup();
    saves.data.set('ABCD', { state: { ...createLobby('ABCD'), pack: { id: 'p1', name: 'Пакет p1' } }, hostToken: 'h1', playerTokens: {} });
    saves.data.set('BCDE', { state: { ...createLobby('BCDE'), pack: { id: 'p1', name: 'Пакет p1' } }, hostToken: 'h2', playerTokens: {} });
    await rooms.restore();
    await rooms.replacePack('h1', Uint8Array.of(2));
    expect(await rooms.packInfo('BCDE')).toMatchObject({ summary: { id: 'p1' } });
    expect(packs.removed).toEqual([]);
  });

  it('restore очищает пакеты истёкших комнат, кроме пакетов в живых комнатах', async () => {
    const { rooms, packs, saves } = setup();
    saves.data.set('ABCD', { state: { ...createLobby('ABCD'), pack: { id: 'p1', name: 'Пакет p1' } }, hostToken: 'h1', playerTokens: {} });
    saves.expiredPackIds = ['p1', 'p2'];
    await rooms.restore();
    expect(await rooms.packInfo('ABCD')).toMatchObject({ summary: { id: 'p1' } });
    expect(packs.removed).toEqual(['p2']);
  });

  it('playerToken возвращает токен игрока', () => {
    const { rooms } = setup();
    const { code } = rooms.createRoom();
    const { playerId, token } = rooms.joinPlayer(code, 'Аня');
    expect(rooms.playerToken(code, playerId)).toBe(token);
  });

  it.each([null, 'p1'])('ошибка записи сохраняет %s после перезапуска и не публикует новый пакет', async (previous) => {
    const { rooms, packs, saves, broadcaster, build } = setup();
    const { code, hostToken } = rooms.createRoom();
    if (previous) await rooms.replacePack(hostToken, Uint8Array.of(1));
    await flush();
    broadcaster.clear();
    saves.fail = true;
    await expect(rooms.replacePack(hostToken, Uint8Array.of(2))).rejects.toThrow('disk');
    expect(rooms.hostView(code).pack?.id ?? null).toBe(previous);
    expect(broadcaster.host).toEqual([]);
    expect(packs.removed).toEqual(['p2']);

    const restored = build();
    await restored.restore();
    expect(restored.hostView(code).pack?.id ?? null).toBe(previous);
  });

  it('действия во время записи смены пакета применяются и записываются с новым пакетом', async () => {
    const { rooms, saves, broadcaster } = setup();
    const { code, hostToken } = rooms.createRoom();
    await rooms.replacePack(hostToken, Uint8Array.of(1));
    const leaving = rooms.joinPlayer(code, 'Боря');
    const save = saves.save;
    saves.save = async (target, data) => {
      if (data.state.pack?.id === 'p2') {
        saves.save = save;
        rooms.joinPlayer(code, 'Аня');
        rooms.disconnect({ code, role: 'player', id: leaving.playerId });
        expect(broadcaster.host.at(-1)?.pack?.id).toBe('p1');
      }
      await save(target, data);
    };
    await rooms.replacePack(hostToken, Uint8Array.of(2));
    await flush();
    const players = [{ name: 'Боря', connected: false }, { name: 'Аня', connected: true }];
    expect(rooms.hostView(code)).toMatchObject({ pack: { id: 'p2' }, players });
    expect(saves.data.get(code)?.state).toMatchObject({ pack: { id: 'p2' }, players });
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

  describe('игра', () => {
    async function inGame(env = setup(), players = 2) {
      const { rooms } = env;
      const { code, hostToken } = rooms.createRoom();
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      const ids = Array.from({ length: players }, (_, i) => rooms.joinPlayer(code, `Игрок${i + 1}`).playerId);
      await rooms.hostAction(code, { type: 'start' });
      return { ...env, code, hostToken, ids };
    }

    async function openQuestion(env: Awaited<ReturnType<typeof inGame>>) {
      const { rooms, code, ids } = env;
      await rooms.hostAction(code, { type: 'next' });
      rooms.pick(code, ids[0] as string, 0, 0);
      await rooms.hostAction(code, { type: 'openButtons' });
    }

    const stepOf = (rooms: RoomService, code: string) => {
      const phase = rooms.hostView(code).phase;
      return phase.kind === 'question' ? phase.step.kind : phase.kind;
    };

    it('start грузит пакет и запускает игру; нет пакета → no_pack, пакет пропал → not_found', async () => {
      const env = setup();
      const { code, hostToken } = env.rooms.createRoom();
      env.rooms.joinPlayer(code, 'Аня');
      await expect(env.rooms.hostAction(code, { type: 'start' })).rejects.toSatisfy((e) => codeOf(e) === 'no_pack');
      await env.rooms.replacePack(hostToken, Uint8Array.of(1));
      env.packs.get = () => Promise.resolve(null);
      await expect(env.rooms.hostAction(code, { type: 'start' })).rejects.toSatisfy((e) => codeOf(e) === 'not_found');
      const ok = await inGame();
      expect(ok.rooms.hostView(ok.code).phase.kind).toBe('roundIntro');
    });

    it('buzz → окно 30 мс → таймер → answering', async () => {
      const env = await inGame();
      await openQuestion(env);
      const { rooms, code, ids, clock } = env;
      rooms.buzz(code, ids[1] as string);
      expect(stepOf(rooms, code)).toBe('open');
      clock.advance(29);
      expect(stepOf(rooms, code)).toBe('open');
      clock.advance(1);
      expect(stepOf(rooms, code)).toBe('answering');
      expect(rooms.hostView(code).phase).toMatchObject({ answeringId: ids[1] });
    });

    it('никто не нажал → reveal по таймеру', async () => {
      const env = await inGame();
      await openQuestion(env);
      env.clock.advance(6999);
      expect(stepOf(env.rooms, env.code)).toBe('open');
      env.clock.advance(1);
      expect(stepOf(env.rooms, env.code)).toBe('reveal');
      expect(env.clock.pending).toBe(0);
    });

    it('при смене состояния прежний таймер заменяется (один на комнату)', async () => {
      const env = await inGame();
      await openQuestion(env);
      expect(env.clock.pending).toBe(1);
      env.rooms.buzz(env.code, env.ids[0] as string);
      expect(env.clock.pending).toBe(1);
      env.clock.advance(30);
      expect(env.clock.pending).toBe(0);
    });

    it('штраф фальстарта: view переразсылается без action, когда он кончается', async () => {
      const env = await inGame();
      const { rooms, code, ids, clock, broadcaster } = env;
      await rooms.hostAction(code, { type: 'next' });
      rooms.pick(code, ids[0] as string, 0, 0);
      rooms.buzz(code, ids[1] as string); // до открытия кнопок
      await rooms.hostAction(code, { type: 'openButtons' });
      const buttonOf = () => {
        const view = broadcaster.players.filter((p) => p.playerId === ids[1]).at(-1)?.view.phase;
        return view?.kind === 'question' ? view.button : null;
      };
      expect(buttonOf()).toBe('penalty');
      clock.advance(999);
      expect(buttonOf()).toBe('penalty');
      clock.advance(1);
      expect(buttonOf()).toBe('open');
    });

    it('тот же state → ни рассылки, ни записи', async () => {
      const env = await inGame();
      await openQuestion(env);
      await flush();
      env.broadcaster.clear();
      const saved = vi.spyOn(env.saves, 'save');
      env.clock.fireAll(); // таймер сработал раньше срока: reducer вернул тот же state
      await flush();
      expect(stepOf(env.rooms, env.code)).toBe('open');
      expect(env.broadcaster.host).toEqual([]);
      expect(saved).not.toHaveBeenCalled();
      expect(env.clock.pending).toBe(1);
      env.clock.advance(7000);
      expect(stepOf(env.rooms, env.code)).toBe('reveal');
    });

    it('права и ошибки правил: pick не того игрока → not_your_turn', async () => {
      const env = await inGame();
      await env.rooms.hostAction(env.code, { type: 'next' });
      expect(() => env.rooms.pick(env.code, env.ids[1] as string, 0, 0)).toThrowError(expect.objectContaining({ code: 'not_your_turn' }));
    });

    it('ошибка в обработчике таймера логируется и не падает', async () => {
      const env = await inGame();
      await openQuestion(env);
      env.broadcaster.sendToHost = () => {
        throw new Error('boom');
      };
      expect(() => env.clock.advance(7000)).not.toThrow();
      expect(env.logger.error).toHaveBeenCalled();
    });

    it('загрузка вне лобби отклоняется', async () => {
      const env = await inGame();
      await expect(env.rooms.replacePack(env.hostToken, Uint8Array.of(2))).rejects.toSatisfy((e) => codeOf(e) === 'not_in_lobby');
      expect(env.packs.removed).toEqual([]);
    });

    it('start: пакет сменился во время загрузки → ошибка, игра не стартует', async () => {
      const env = setup();
      const { code, hostToken } = env.rooms.createRoom();
      env.rooms.joinPlayer(code, 'Аня');
      await env.rooms.replacePack(hostToken, Uint8Array.of(1));
      const get = env.packs.get;
      env.packs.get = async (id) => {
        const found = await get(id);
        env.packs.get = get;
        await env.rooms.replacePack(hostToken, Uint8Array.of(2));
        return found;
      };
      await expect(env.rooms.hostAction(code, { type: 'start' })).rejects.toSatisfy((e) => codeOf(e) === 'wrong_phase');
      expect(env.rooms.hostView(code).phase.kind).toBe('lobby');
    });

    it('playAgain возвращает устройства в лобби и запускает тот же пакет повторно', async () => {
      const { rooms, code, ids } = await inGame();
      const previous = rooms.hostView(code);
      await rooms.hostAction(code, { type: 'skipRound' });
      await rooms.hostAction(code, { type: 'skipRound' });
      await rooms.hostAction(code, { type: 'playAgain' });
      expect(rooms.hostView(code)).toMatchObject({
        phase: { kind: 'lobby' }, pack: previous.pack, players: previous.players, canUndo: false,
      });
      expect(rooms.screenView(code).phase.kind).toBe('lobby');
      for (const id of ids) expect(rooms.playerView(code, id).phase.kind).toBe('lobby');
      await rooms.hostAction(code, { type: 'start' });
      expect(rooms.hostView(code).phase.kind).toBe('roundIntro');
    });

    it('во время замены блокируются повторная загрузка и запуск игры', async () => {
      const { rooms, packs } = setup();
      const { code, hostToken } = rooms.createRoom();
      rooms.joinPlayer(code, 'Аня');
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      const importSiq = packs.importSiq;
      packs.importSiq = async (bytes) => {
        await expect(rooms.replacePack(hostToken, bytes)).rejects.toSatisfy((e) => codeOf(e) === 'wrong_phase');
        await expect(rooms.hostAction(code, { type: 'start' })).rejects.toSatisfy((e) => codeOf(e) === 'wrong_phase');
        return importSiq(bytes);
      };
      await rooms.replacePack(hostToken, Uint8Array.of(2));
      await rooms.hostAction(code, { type: 'start' });
      expect(rooms.hostView(code)).toMatchObject({ phase: { kind: 'roundIntro' }, pack: { id: 'p2' } });
      expect(packs.removed).toEqual(['p1']);
    });

    it('restore: открытые кнопки отсчитываются заново от момента перезапуска', async () => {
      const saves = new FakeSaves();
      const first = await inGame(setup(saves));
      await openQuestion(first);
      await flush();
      const second = setup(saves);
      second.clock.time = first.clock.time + 60_000;
      await second.rooms.restore();
      expect(second.clock.pending).toBe(1);
      second.clock.advance(BUZZ_TIMEOUT_MS - 1);
      expect(stepOf(second.rooms, first.code)).toBe('open');
      second.clock.advance(1);
      expect(stepOf(second.rooms, first.code)).toBe('reveal');
    });

    it('сохранения: пока идёт запись, промежуточные состояния пропускаются, остаётся последнее', async () => {
      const writes: RoomSave[] = [];
      const gates: (() => void)[] = [];
      const saves = new FakeSaves();
      saves.save = (_code, data) => {
        writes.push(data);
        return new Promise<void>((resolve) => gates.push(resolve));
      };
      const { rooms } = setup(saves);
      const { code } = rooms.createRoom(); // запись 1 стартует
      for (let i = 0; i < 5; i++) rooms.joinPlayer(code, `И${i}`); // копятся
      expect(writes).toHaveLength(1);
      gates[0]?.();
      await flush();
      expect(writes).toHaveLength(2);
      expect(writes[1]?.state.players).toHaveLength(5);
      gates[1]?.();
      await flush();
      expect(writes).toHaveLength(2);
    });
  });
});
