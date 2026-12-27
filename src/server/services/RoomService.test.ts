import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, MAX_PLAYERS, type GameRecord, type HostView, type PlayerView, type RoomCode, type ScreenView } from '../../shared/game/index.ts';
import { AppError, type HostAddresses, type MediaCommand, type MediaStatus, type PackSummary } from '../../shared/protocol/index.ts';
import type { Broadcaster, PackLibrary, Scheduler } from './ports.ts';
import { question, samplePack, TEST_SETTINGS } from '../../shared/game/testing.ts';
import type { SavedRoom } from '../storage/RoomRepository.ts';
import { AiClient } from './ai/AiClient.ts';
import { JudgeService } from './ai/JudgeService.ts';
import { mockModel } from './ai/testing.ts';
import { ROOM_IDLE_MS, RoomService, type RoomRandom, type RoomServiceDeps } from './RoomService.ts';

class FakeBroadcaster implements Broadcaster {
  host: HostView[] = [];
  screens: ScreenView[] = [];
  players: { playerId: string; view: PlayerView }[] = [];
  addresses: HostAddresses[] = [];
  removed: string[] = [];
  joinUrls: string[] = [];
  sendToHost = (_code: RoomCode, view: HostView) => void this.host.push(view);
  sendToScreens = (_code: RoomCode, view: ScreenView) => void this.screens.push(view);
  sendToPlayer = (_code: RoomCode, playerId: string, view: PlayerView) => void this.players.push({ playerId, view });
  sendAddressesToHost = (_code: RoomCode, addresses: HostAddresses) => void this.addresses.push(addresses);
  sendJoinUrlToScreens = (_code: RoomCode, joinUrl: string) => void this.joinUrls.push(joinUrl);
  sendMediaCommandToScreens = vi.fn<(code: RoomCode, command: MediaCommand) => void>();
  sendMediaStatusToHost = vi.fn<(code: RoomCode, status: MediaStatus) => void>();
  notifyPlayerRemoved = (_code: RoomCode, playerId: string) => void this.removed.push(playerId);
  claimResults: { claimId: string; result: { playerId: string; token: string } | null }[] = [];
  sendClaimResult = (_code: RoomCode, claimId: string, result: { playerId: string; token: string } | null) =>
    void this.claimResults.push({ claimId, result });
  clear() {
    this.host = [];
    this.screens = [];
    this.players = [];
  }
}

function summary(id: string): PackSummary {
  return { id, name: `Пакет ${id}`, rounds: 1, questions: 1, mediaCount: 0, sizeBytes: 1, importedAt: '2026-01-01T00:00:00.000Z', sourceVersion: 5, warnings: 0 };
}

function fakePacks(ids: string[]): PackLibrary & { removed: string[] } {
  const removed: string[] = [];
  const report = { sourceVersion: 5 as const, stats: { rounds: 1, themes: 1, questions: 1, media: 0 }, warnings: [] };
  return {
    removed,
    info: (id) => Promise.resolve(ids.includes(id) ? { summary: summary(id), report, authors: [], sources: [], tags: [], rounds: [] } : null),
    get: (id) => Promise.resolve(ids.includes(id) ? { summary: summary(id), pack: samplePack(), media: {} } : null),
    remove: (id) => {
      removed.push(id);
      return Promise.resolve(ids.includes(id));
    },
    importSiq: (bytes) => {
      const id = `p${bytes[0]}`;
      if (!ids.includes(id)) return Promise.reject(new Error('invalid package'));
      return Promise.resolve({ summary: summary(id), report });
    },
    // снимок черновика: id пакета — его название
    importDraft: ({ pack }) => Promise.resolve({ summary: summary(pack.name), report: { ...report, sourceVersion: 'draft' } }),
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

/** История в памяти: `saved` — все вызовы записи по порядку. */
function fakeHistory() {
  const saved: GameRecord[] = [];
  return {
    saved,
    save: vi.fn((record: GameRecord) => { saved.push(record); return Promise.resolve(); }),
    list: () => Promise.resolve([]),
    get: (id: string) => Promise.resolve(saved.findLast((record) => record.id === id) ?? null),
    remove: vi.fn(() => Promise.resolve()),
    clear: () => Promise.resolve(),
  };
}

function setup() {
  const clock = new FakeClock();
  const history = fakeHistory();
  const broadcaster = new FakeBroadcaster();
  const packs = fakePacks(['p1', 'p2']);
  let n = 0;
  const random: RoomRandom = { int: (max) => (n++ * 7) % max, token: () => `tok${n++}`, fraction: () => 0 };
  const logger = { error: vi.fn() };
  const addresses = [
    { address: '192.168.1.5', interfaceName: 'Wi-Fi' },
    { address: '10.0.0.2', interfaceName: 'Eth' },
  ];
  const build = (extra: Partial<RoomServiceDeps> = {}) =>
    new RoomService({
      aiReady: () => true,
      ...extra,
      broadcaster,
      packs,
      now: clock.now,
      random,
      scheduler: clock,
      addresses: () => addresses,
      publicPort: 3000,
      logger,
      history,
    });
  return { rooms: build(), build, broadcaster, packs, logger, clock, history, addresses };
}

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
    broadcaster.clear();
    const { playerId } = rooms.joinPlayer(code, 'Аня');
    expect(broadcaster.host.at(-1)?.players.map((p) => p.name)).toEqual(['Аня']);
    expect(broadcaster.screens.at(-1)?.players).toHaveLength(1);
    expect(broadcaster.players.at(-1)).toMatchObject({ playerId, view: { me: { name: 'Аня' } } });
  });

  it('9-й игрок получает room_full', () => {
    const { rooms } = setup();
    const { code } = rooms.createRoom();
    for (let i = 0; i < MAX_PLAYERS; i++) rooms.joinPlayer(code, `И${i}`);
    expect(() => rooms.joinPlayer(code, 'Лишний')).toThrowError(expect.objectContaining({ code: 'room_full' }));
  });

  it('неизвестная комната → room_not_found', () => {
    const { rooms } = setup();
    expect(() => rooms.joinScreen('ZZZZ')).toThrowError(expect.objectContaining({ code: 'room_not_found' }));
    rooms.createRoom();
    expect(() => rooms.joinPlayer('ZZZZ', 'x')).toThrowError(expect.objectContaining({ code: 'room_not_found' }));
    expect(() => rooms.resumeHost('ZZZZ', 'x')).toThrowError(expect.objectContaining({ code: 'room_not_found' }));
    expect(() => rooms.resumePlayer('ZZZZ', 'x')).toThrowError(expect.objectContaining({ code: 'room_not_found' }));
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

  it('«Это я»: запрос, отказ, подтверждение с новым токеном; возврат по токену снимает запрос', () => {
    const { rooms, broadcaster } = setup();
    const { code } = rooms.createRoom();
    const { playerId, token } = rooms.joinPlayer(code, 'Аня');
    expect(() => rooms.claimPlayer(code, playerId)).toThrowError(expect.objectContaining({ code: 'player_connected' }));
    rooms.disconnect({ code, role: 'player', id: playerId });
    expect(rooms.claimablePlayers(code)).toEqual([{ id: playerId, name: 'Аня', color: 0 }]);

    const first = rooms.claimPlayer(code, playerId);
    expect(() => rooms.claimPlayer(code, playerId)).toThrowError(expect.objectContaining({ code: 'claim_pending' }));
    expect(rooms.hostView(code).claims).toEqual([{ id: first.claimId, playerId }]);
    rooms.resolveClaim(code, first.claimId, false);
    expect(broadcaster.claimResults).toEqual([{ claimId: first.claimId, result: null }]);
    expect(rooms.hostView(code).claims).toEqual([]);

    const second = rooms.claimPlayer(code, playerId);
    rooms.resolveClaim(code, second.claimId, true);
    const granted = broadcaster.claimResults.at(-1)?.result;
    expect(granted?.playerId).toBe(playerId);
    expect(() => rooms.resumePlayer(code, token)).toThrowError(expect.objectContaining({ code: 'not_found' }));
    expect(rooms.resumePlayer(code, granted?.token ?? '')).toEqual({ playerId });

    rooms.disconnect({ code, role: 'player', id: playerId });
    const third = rooms.claimPlayer(code, playerId);
    rooms.resumePlayer(code, granted?.token ?? '');
    expect(broadcaster.claimResults.at(-1)).toEqual({ claimId: third.claimId, result: null });
    expect(rooms.hostView(code).claims).toEqual([]);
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

  it('resumeHost проверяет токен', () => {
    const { rooms } = setup();
    const { code, hostToken } = rooms.createRoom();
    expect(() => rooms.resumeHost(code, hostToken)).not.toThrow();
    expect(() => rooms.resumeHost(code, 'bad')).toThrowError(expect.objectContaining({ code: 'not_found' }));
  });

  it('выбранный адрес пропал: при возврате пульта экран получает новую ссылку', () => {
    const { rooms, broadcaster, addresses } = setup();
    const { code, hostToken } = rooms.createRoom();
    addresses.shift();
    rooms.resumeHost(code, hostToken);
    expect(broadcaster.joinUrls).toEqual([`http://10.0.0.2:3000/join/${code}`]);
    rooms.resumeHost(code, hostToken);
    expect(broadcaster.joinUrls).toHaveLength(1);
  });

  it('setAddress принимает только адрес из списка и шлёт его хосту', () => {
    const { rooms, broadcaster } = setup();
    const { code } = rooms.createRoom();
    rooms.setAddress(code, '10.0.0.2');
    expect(broadcaster.addresses.at(-1)?.joinUrl).toBe(`http://10.0.0.2:3000/join/${code}`);
    expect(broadcaster.joinUrls).toEqual([`http://10.0.0.2:3000/join/${code}`]);
    expect(rooms.joinUrl(code)).toBe(`http://10.0.0.2:3000/join/${code}`);
    expect(() => rooms.setAddress(code, '1.2.3.4')).toThrowError(expect.objectContaining({ code: 'address_not_found' }));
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

  it('удаление из истории передаёт только id партии', async () => {
    const { rooms, history } = setup();
    await rooms.deleteHistoryGame('g1');
    expect(history.remove).toHaveBeenCalledWith('g1');
  });

  it('screenPackPreview: null без пакета, иначе краткие сведения со статистикой отчёта', async () => {
    const { rooms } = setup();
    const { code, hostToken } = rooms.createRoom();
    expect(await rooms.screenPackPreview(code)).toBeNull();
    await rooms.replacePack(hostToken, Uint8Array.of(1));
    expect(await rooms.screenPackPreview(code)).toEqual({
      id: 'p1',
      authors: [],
      tags: [],
      difficulty: undefined,
      description: undefined,
      logoUrl: undefined,
      rounds: 1,
      themes: 1,
      questions: 1,
    });
  });

  it('playerToken возвращает токен игрока', () => {
    const { rooms } = setup();
    const { code } = rooms.createRoom();
    const { playerId, token } = rooms.joinPlayer(code, 'Аня');
    expect(rooms.playerToken(code, playerId)).toBe(token);
  });

  it('сохранённая комната восстанавливается на паузе: все отключены, вход по прежним токенам', async () => {
    const saved: SavedRoom[] = [];
    const env = setup();
    const store = { save: (room: SavedRoom) => void saved.push(room), remove: vi.fn() };
    const rooms = env.build({ store });
    const { code, hostToken } = rooms.createRoom();
    rooms.hostEntered(code);
    const { playerId, token } = rooms.joinPlayer(code, 'Аня');
    await rooms.hostAction(code, { type: 'updateSettings', settings: { ...DEFAULT_SETTINGS, buzzSec: 7 } });
    const last = saved.at(-1);
    if (!last) throw new Error('not saved');

    const restarted = env.build();
    restarted.restore([JSON.parse(JSON.stringify(last)) as SavedRoom]);
    const view = restarted.hostView(code);
    expect(view.hostConnected).toBe(false);
    expect(view.players).toMatchObject([{ id: playerId, connected: false }]);
    expect(view.settings.buzzSec).toBe(7);
    expect(restarted.resumePlayer(code, token)).toEqual({ playerId });
    expect(() => restarted.resumeHost(code, hostToken)).not.toThrow();
    restarted.hostEntered(code);
    expect(restarted.hostView(code).hostConnected).toBe(true);
  });

  it('комната без подключений 30 минут удаляется вместе с файлом и пакетом; подключение обнуляет отсчёт', async () => {
    const env = setup();
    const store = { save: vi.fn(), remove: vi.fn() };
    const rooms = env.build({ store });
    const { code, hostToken } = rooms.createRoom();
    rooms.hostEntered(code);
    await rooms.replacePack(hostToken, Uint8Array.of(1));
    rooms.disconnect({ code, role: 'host' });
    env.clock.advance(ROOM_IDLE_MS - 1000);
    rooms.hostEntered(code);
    rooms.disconnect({ code, role: 'host' });
    env.clock.advance(ROOM_IDLE_MS - 1000);
    expect(() => rooms.hostView(code)).not.toThrow();
    env.clock.advance(1000);
    await Promise.resolve();
    expect(() => rooms.hostView(code)).toThrowError(expect.objectContaining({ code: 'room_not_found' }));
    expect(store.remove).toHaveBeenCalledWith(code);
    expect(env.packs.removed).toContain('p1');
    expect(rooms.isHostToken(hostToken)).toBe(false);
  });

  it('новый сервер начинает без комнат предыдущего запуска', () => {
    const { rooms, build } = setup();
    const { code, hostToken } = rooms.createRoom();
    expect(() => build().resumeHost(code, hostToken)).toThrow();
  });

  describe('игра', () => {
    async function inGame(env = setup(), players = 2) {
      const { rooms } = env;
      const { code, hostToken } = rooms.createRoom();
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      const ids = Array.from({ length: players }, (_, i) => rooms.joinPlayer(code, `Игрок${i + 1}`).playerId);
      await rooms.hostAction(code, { type: 'updateSettings', settings: TEST_SETTINGS });
      await rooms.hostAction(code, { type: 'start' });
      return { ...env, code, hostToken, ids };
    }

    async function openQuestion(env: Awaited<ReturnType<typeof inGame>>) {
      const { rooms, code } = env;
      await rooms.hostAction(code, { type: 'next' });
      await rooms.hostAction(code, { type: 'pick', themeIndex: 0, questionIndex: 0 });
      await rooms.hostAction(code, { type: 'openButtons' });
    }

    const BUZZ_MS = DEFAULT_SETTINGS.buzzSec * 1000;

    const stepOf = (rooms: RoomService, code: string) => {
      const phase = rooms.hostView(code).phase;
      return phase.kind === 'question' ? phase.step.kind : phase.kind;
    };

    it('start грузит пакет и запускает игру; нет пакета → no_pack, пакет пропал → pack_not_found', async () => {
      const env = setup();
      const { code, hostToken } = env.rooms.createRoom();
      env.rooms.joinPlayer(code, 'Аня');
      await expect(env.rooms.hostAction(code, { type: 'start' })).rejects.toSatisfy((e) => codeOf(e) === 'no_pack');
      await env.rooms.replacePack(hostToken, Uint8Array.of(1));
      env.packs.get = () => Promise.resolve(null);
      await expect(env.rooms.hostAction(code, { type: 'start' })).rejects.toSatisfy((e) => codeOf(e) === 'pack_not_found');
      const ok = await inGame();
      expect(ok.rooms.hostView(ok.code).phase.kind).toBe('roundIntro');
    });

    it('случайные особые вопросы меняют только пакет партии, следующий старт без них — типы из пакета', async () => {
      const env = setup();
      const saved: SavedRoom[] = [];
      const rooms = env.build({ store: { save: (room) => void saved.push(room), remove: vi.fn() } });
      const library = samplePack();
      env.packs.get = (id) => Promise.resolve({ summary: summary(id), pack: library, media: {} });
      const roundTypes = () => saved.at(-1)?.state.game?.pack.rounds[0]?.themes.flatMap((t) => t.questions.map((q) => q.type));
      const { code, hostToken } = rooms.createRoom();
      rooms.joinPlayer(code, 'Аня');
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      await rooms.hostAction(code, { type: 'start', randomSpecials: { percent: 100, types: ['stake', 'forAll'] } });
      expect(roundTypes()).toHaveLength(3);
      expect(roundTypes()).not.toContain('simple');
      expect(library).toEqual(samplePack());

      await rooms.hostAction(code, { type: 'finishGame' });
      await rooms.hostAction(code, { type: 'playAgain' });
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      await rooms.hostAction(code, { type: 'start' });
      expect(roundTypes()).toEqual(['simple', 'simple', 'simple']);
    });

    /** Пропуск раундов: финал без участников с плюсом и пустой раунд пропускаются, после последнего — итоги. */
    async function finishedGame(env = setup()) {
      const game = await inGame(env);
      await game.rooms.hostAction(game.code, { type: 'skipRound' });
      await game.rooms.hostAction(game.code, { type: 'skipRound' });
      return game;
    }

    it('при старте история не пишется, законченная партия пишется один раз', async () => {
      const env = await inGame();
      expect(env.history.save).not.toHaveBeenCalled();
      const game = await finishedGame(env);
      expect(game.rooms.hostView(game.code).phase).toMatchObject({ kind: 'finished' });
      expect(env.history.saved).toHaveLength(1);
      expect(env.history.saved[0]).toMatchObject({ packId: 'p1', players: [{ name: 'Игрок1' }, { name: 'Игрок2' }], ratings: [] });
      await game.rooms.hostAction(game.code, { type: 'next' }).catch(() => {});
      expect(env.history.saved).toHaveLength(1);
    });

    it('досрочный конец в историю не пишется', async () => {
      const game = await inGame();
      await game.rooms.hostAction(game.code, { type: 'finishGame' });
      expect(game.history.save).not.toHaveBeenCalled();
    });

    it('оценки и правка счёта в итогах перезаписывают итоги, тот же голос — нет', async () => {
      const game = await finishedGame();
      const { rooms, code, ids, history } = game;
      await rooms.hostAction(code, { type: 'rate', stars: 4 });
      rooms.playerAction(code, ids[0] as string, { type: 'rate', stars: 5 });
      rooms.playerAction(code, ids[0] as string, { type: 'rate', stars: 5 });
      await rooms.hostAction(code, { type: 'adjustScore', playerId: ids[1] as string, score: 700 });
      expect(history.saved.map((record) => record.ratings)).toEqual([[], [4], [4, 5], [4, 5]]);
      expect(history.saved.at(-1)?.players[1]?.score).toBe(700);
      expect(new Set(history.saved.map((record) => record.id)).size).toBe(1);
      const last = history.saved.at(-1)!;
      expect(await rooms.historyAnswers(last.id)).toEqual(last.answers);
      await expect(rooms.historyAnswers('none')).rejects.toThrow('not_found');
    });

    it('ошибка записи истории только в лог: итоги на месте', async () => {
      const env = setup();
      env.history.save.mockImplementation(() => Promise.reject(new Error('disk full')));
      const game = await finishedGame(env);
      await Promise.resolve();
      expect(game.rooms.hostView(game.code).phase).toMatchObject({ kind: 'finished' });
      expect(env.logger.error).toHaveBeenCalled();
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

    it('медиа-команды и прогресс относятся только к отображаемому аудио или видео', async () => {
      const env = await inGame();
      const { rooms, code, clock, broadcaster } = env;
      await openQuestion(env);
      const command = { type: 'play', context: 'old', index: 1 } as const;
      expect(() => rooms.hostMediaCommand(code, command)).toThrowError(expect.objectContaining({ code: 'wrong_phase' }));

      clock.advance(5000);
      await rooms.hostAction(code, { type: 'reveal' });
      const before = rooms.hostView(code);
      const { mediaContext } = before;
      if (!mediaContext) throw new Error('В ответе ожидается аудио');
      broadcaster.clear();

      const play = { ...command, context: mediaContext };
      const enableSound = { type: 'enableSound', context: mediaContext } as const;
      const status = { context: mediaContext, index: 1, position: 0.5, duration: 3, volume: 1, state: 'playing' } as const;
      expect(() => rooms.hostMediaCommand(code, { ...play, index: 0 })).toThrowError(expect.objectContaining({ code: 'not_found' }));
      expect(() => rooms.screenMediaStatus(code, { ...status, index: 2 })).toThrowError(expect.objectContaining({ code: 'not_found' }));
      expect(() => rooms.screenMediaStatus(code, { ...status, context: 'old' })).toThrowError(expect.objectContaining({ code: 'wrong_phase' }));

      rooms.hostMediaCommand(code, enableSound);
      rooms.hostMediaCommand(code, play);
      rooms.screenMediaStatus(code, status);
      expect(broadcaster.sendMediaCommandToScreens.mock.calls).toEqual([[code, enableSound], [code, play]]);
      expect(broadcaster.sendMediaStatusToHost.mock.calls).toEqual([[code, status]]);
      expect(rooms.hostView(code)).toEqual(before);
      expect(clock.pending).toBe(0);
      expect(broadcaster.host).toEqual([]);
      expect(broadcaster.screens).toEqual([]);

      await rooms.hostAction(code, { type: 'next' });
      expect(() => rooms.hostMediaCommand(code, play)).toThrowError(expect.objectContaining({ code: 'wrong_phase' }));
      expect(() => rooms.screenMediaStatus(code, status)).toThrowError(expect.objectContaining({ code: 'wrong_phase' }));
    });

    it('отсчёт ждёт, пока экран покажет вопрос; закрылся последний экран — больше не ждёт', async () => {
      const pack = samplePack();
      const clip = { kind: 'video', src: 'v.mp4', placement: 'screen', waitForFinish: true } as const;
      pack.rounds[0]!.themes[0]!.questions[0] = question(100, 'Q', { content: [clip] });
      const waiting = async () => {
        const env = setup();
        env.packs.get = (id) => Promise.resolve({ summary: summary(id), pack, media: {} });
        const game = await inGame(env);
        await game.rooms.hostAction(game.code, { type: 'updateSettings', settings: { ...DEFAULT_SETTINGS, questionTimer: 'afterShow' } });
        game.rooms.joinScreen(game.code);
        game.rooms.joinScreen(game.code);
        await openQuestion(game);
        expect(game.rooms.screenView(game.code).phase).toMatchObject({ step: { kind: 'open' }, timer: null });
        return game;
      };
      const { rooms, code, broadcaster } = await waiting();
      expect(() => rooms.screenQuestionShown(code, 'old')).toThrowError(expect.objectContaining({ code: 'wrong_phase' }));
      rooms.screenQuestionShown(code, rooms.screenView(code).mediaContext ?? '');
      expect(broadcaster.screens.at(-1)?.phase).toMatchObject({ timer: { durationMs: BUZZ_MS } });

      const closed = await waiting();
      closed.rooms.disconnect({ code: closed.code, role: 'screen' });
      expect(closed.rooms.screenView(closed.code).phase).toMatchObject({ timer: null });
      closed.rooms.disconnect({ code: closed.code, role: 'screen' });
      expect(closed.rooms.screenView(closed.code).phase).toMatchObject({ timer: { durationMs: BUZZ_MS } });
    });

    describe('ведущий отключился', () => {
      it('пульт вернулся за 3 с (F5) — паузы нет', async () => {
        const env = await inGame();
        const { rooms, code, clock } = env;
        rooms.hostEntered(code);
        await openQuestion(env);
        rooms.disconnect({ code, role: 'host' });
        clock.advance(2000);
        rooms.hostEntered(code);
        clock.advance(BUZZ_MS);
        expect(rooms.screenView(code).hostConnected).toBe(true);
        expect(rooms.screenView(code).phase).toMatchObject({ step: { kind: 'open' }, timer: null, buzzTimedOut: true });
      });

      it('нет пульта дольше 3 с — пауза с момента закрытия, при возврате окно кнопки дорабатывает остаток', async () => {
        const env = await inGame();
        const { rooms, code, clock, ids } = env;
        rooms.hostEntered(code);
        await openQuestion(env);
        clock.advance(1000);
        rooms.disconnect({ code, role: 'host' });
        clock.advance(2999);
        expect(rooms.screenView(code).hostConnected).toBe(true);
        clock.advance(1);
        expect(rooms.screenView(code).hostConnected).toBe(false);
        expect(rooms.playerView(code, ids[0] as string).phase).toMatchObject({ timer: { pausedAt: clock.time - 3000 } });
        clock.advance(60_000);
        expect(stepOf(rooms, code)).toBe('open');
        expect(() => rooms.buzz(code, ids[0] as string)).toThrowError(expect.objectContaining({ code: 'host_disconnected' }));

        rooms.hostEntered(code);
        expect(rooms.screenView(code).hostConnected).toBe(true);
        clock.advance(BUZZ_MS - 1001);
        expect(stepOf(rooms, code)).toBe('open');
        clock.advance(1);
        expect(rooms.screenView(code).phase).toMatchObject({ step: { kind: 'open' }, timer: null, buzzTimedOut: true });
      });

      it('закрылась одна из двух вкладок пульта — паузы нет', async () => {
        const env = await inGame();
        const { rooms, code, clock } = env;
        rooms.hostEntered(code);
        rooms.hostEntered(code);
        rooms.disconnect({ code, role: 'host' });
        clock.advance(10_000);
        expect(rooms.screenView(code).hostConnected).toBe(true);
      });
    });

    describe('автоведущий', () => {
      async function autoGame(env = setup()) {
        const game = await inGame(env);
        await game.rooms.hostAction(game.code, { type: 'setHostMode', mode: 'auto' });
        return game;
      }

      it('ходит сам одним таймером, закрытый пульт его не останавливает', async () => {
        const env = await autoGame();
        const { rooms, code, clock } = env;
        rooms.hostEntered(code);
        rooms.disconnect({ code, role: 'host' });
        clock.advance(4999);
        expect(stepOf(rooms, code)).toBe('roundIntro');
        clock.advance(1);
        expect(stepOf(rooms, code)).toBe('board');
        expect(rooms.screenView(code).hostConnected).toBe(true);
        // время хода вышло: случайный вопрос
        clock.advance(30_000);
        expect(stepOf(rooms, code)).toBe('reading');
      });

      it('игрок с ходом выбирает вопрос, нажимает и пишет ответ', async () => {
        const { rooms, code, clock, ids } = await autoGame();
        const [first, second] = ids as [string, string];
        clock.advance(5000);
        expect(() => rooms.playerAction(code, second, { type: 'pick', themeIndex: 0, questionIndex: 1 })).toThrowError(expect.objectContaining({ code: 'not_your_turn' }));
        rooms.playerAction(code, first, { type: 'pick', themeIndex: 0, questionIndex: 1 });
        clock.advance(2500);
        rooms.buzz(code, second);
        clock.advance(30);
        rooms.playerAction(code, second, { type: 'submitAnswer', text: 'ОТВЕТ q2' });
        expect(rooms.hostView(code).players[1]?.score).toBe(200);
        clock.advance(5000);
        expect(rooms.hostView(code).phase).toMatchObject({ kind: 'board', chooserId: second });
      });

      it('равные сроки: сначала «время вышло», ход не делается', async () => {
        const env = await autoGame();
        const { rooms, code, clock } = env;
        await rooms.hostAction(code, { type: 'updateSettings', settings: { ...DEFAULT_SETTINGS, roundMin: 1, stakeSec: 60 } });
        clock.advance(5000 + 60_000);
        // раунд закончился по времени, случайный вопрос не открыт
        expect(rooms.hostView(code).phase).toMatchObject({ kind: 'roundIntro', round: { index: 3 } });
      });

      it('сбойный ход пишется в лог и повторяется не раньше чем через секунду', async () => {
        const env = await autoGame();
        const { rooms, code, clock, broadcaster, logger } = env;
        const send = vi.spyOn(broadcaster, 'sendToScreens').mockImplementation(() => { throw new Error('boom'); });
        clock.advance(5000);
        expect(logger.error).toHaveBeenCalledTimes(1);
        clock.advance(999);
        expect(logger.error).toHaveBeenCalledTimes(1);
        send.mockRestore();
        clock.advance(60_000);
        expect(stepOf(rooms, code)).not.toBe('roundIntro');
      });

      it('без модели не включается: `ai_not_configured`, режим прежний, к человеку вернуться можно', async () => {
        const env = setup();
        const { code, rooms } = await inGame({ ...env, rooms: env.build({ aiReady: () => false }) });
        await expect(rooms.hostAction(code, { type: 'setHostMode', mode: 'auto' })).rejects.toMatchObject({ code: 'ai_not_configured' });
        expect(rooms.hostView(code).hostMode).toBe('human');
        await rooms.hostAction(code, { type: 'setHostMode', mode: 'human' });
      });

      it('наблюдатель узнаёт о каждом изменении и об удалении; его сбой игру не останавливает', async () => {
        const env = setup();
        const observer = { changed: vi.fn(() => { throw new Error('boom'); }), closed: vi.fn() };
        env.rooms.observe(observer);
        const { code, rooms, clock, logger } = await inGame(env);
        const calls = observer.changed.mock.calls.length;
        rooms.apply(code, { type: 'next', at: clock.time });
        expect(observer.changed).toHaveBeenCalledTimes(calls + 1);
        expect(observer.changed).toHaveBeenLastCalledWith(code, expect.objectContaining({ phase: { kind: 'board' } }));
        expect(logger.error).toHaveBeenCalled();
        for (const id of rooms.hostView(code).players.map((player) => player.id)) rooms.disconnect({ code, role: 'player', id });
        clock.advance(ROOM_IDLE_MS);
        expect(observer.closed).toHaveBeenCalledWith(code);
      });

      it('партия с моделью: верно, неверно, сбой с решением человека, перезапуск посреди проверки, итоги', async () => {
        const saved: SavedRoom[] = [];
        const env = setup();
        const verdict = (correct: boolean) => JSON.stringify({ reason: 'так решила модель', correct });
        const replies: (string | (() => Promise<string>))[] = [];
        const model = mockModel(() => { const reply = replies.shift() ?? 'мусор'; return typeof reply === 'string' ? Promise.resolve(reply) : reply(); });
        const withJudge = (rooms: RoomService) => {
          const ai = new AiClient({ model, log: { write: () => {} }, logger: { warn: vi.fn() }, retryPauseMs: 0 });
          rooms.observe(new JudgeService(ai, rooms, env.logger));
          return rooms;
        };
        let rooms = withJudge(env.build({ store: { save: (room) => void saved.push(room), remove: vi.fn() } }));
        const { code, clock, ids } = await autoGame({ ...env, rooms });
        const [first, second] = ids as [string, string];
        const score = (id: string) => rooms.hostView(code).players.find((player) => player.id === id)?.score;
        /** Игрок с ходом открывает вопрос, `id` нажимает и пишет ответ. */
        const answer = (id: string, themeIndex: number, questionIndex: number, text: string) => {
          const view = rooms.hostView(code).phase;
          if (view.kind !== 'board') throw new Error(`not a board: ${view.kind}`);
          rooms.playerAction(code, view.chooserId ?? '', { type: 'pick', themeIndex, questionIndex });
          while (stepOf(rooms, code) === 'reading') clock.advance(100);
          rooms.buzz(code, id);
          clock.advance(30);
          rooms.playerAction(code, id, { type: 'submitAnswer', text });
        };
        const until = (step: string) => { for (let i = 0; i < 600 && stepOf(rooms, code) !== step; i++) clock.advance(100); expect(stepOf(rooms, code)).toBe(step); };

        clock.advance(5000);
        replies.push(verdict(true));
        answer(first, 0, 1, 'почти');
        expect(rooms.screenView(code).phase).toMatchObject({ answerText: 'почти', waitsForHost: false });
        await vi.waitFor(() => expect(stepOf(rooms, code)).toBe('reveal'));
        expect(score(first)).toBe(200);
        until('board');

        // неверно, а затем сбой у следующего
        replies.push(verdict(false));
        answer(second, 1, 0, 'мимо');
        await vi.waitFor(() => expect(score(second)).toBe(-100));
        rooms.buzz(code, first);
        clock.advance(30);
        rooms.playerAction(code, first, { type: 'submitAnswer', text: 'непонятно' });
        await vi.waitFor(() => expect(rooms.screenView(code).phase).toMatchObject({ waitsForHost: true }));
        clock.advance(60_000);
        expect(stepOf(rooms, code)).toBe('answering');
        await rooms.hostAction(code, { type: 'judge', correct: true });
        expect(score(first)).toBe(300);
        until('board');

        // сервер упал, пока модель думала: после перезапуска ответ проверяют заново
        replies.push(() => new Promise(() => {}), verdict(true));
        answer(first, 0, 0, 'на проверке');
        const last = JSON.parse(JSON.stringify(saved.at(-1))) as SavedRoom;
        rooms = withJudge(env.build());
        await vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(5));
        rooms.restore([last]);
        await vi.waitFor(() => expect(score(first)).toBe(400));

        // дальше никто не отвечает: финал с одним участником и последний раунд заканчиваются сами
        for (let i = 0; i < 2000 && rooms.hostView(code).phase.kind !== 'finished'; i++) {
          clock.advance(1000);
          await Promise.resolve();
        }
        expect(rooms.hostView(code).phase.kind).toBe('finished');
        expect(env.history.saved.at(-1)?.answers.filter((record) => record.text)).toMatchObject([
          { text: 'почти', correct: true }, { text: 'мимо', correct: false }, { text: 'непонятно', correct: true }, { text: 'на проверке', correct: true }]);
      });

      it('перезапуск сервера продолжает партию с того же места', async () => {
        const saved: SavedRoom[] = [];
        const env = setup();
        const rooms = env.build({ store: { save: (room) => void saved.push(room), remove: vi.fn() } });
        const { code, clock } = await autoGame({ ...env, rooms });
        clock.advance(2000);
        const last = JSON.parse(JSON.stringify({ ...saved.at(-1), savedAt: clock.time })) as SavedRoom;
        clock.time += 600_000;
        const restarted = env.build();
        restarted.restore([last]);
        clock.advance(2999);
        expect(stepOf(restarted, code)).toBe('roundIntro');
        clock.advance(1);
        expect(stepOf(restarted, code)).toBe('board');
      });

      it('«Это я» подтверждается сразу, ждавшие запросы — при переключении; подключённого занять нельзя', async () => {
        const env = await inGame();
        const { rooms, code, ids, broadcaster } = env;
        const [first, second] = ids as [string, string];
        const token = rooms.playerToken(code, first);
        rooms.disconnect({ code, role: 'player', id: first });
        const { claimId } = rooms.claimPlayer(code, first);
        expect(broadcaster.claimResults).toEqual([]);
        await rooms.hostAction(code, { type: 'setHostMode', mode: 'auto' });
        expect(broadcaster.claimResults).toMatchObject([{ claimId, result: { playerId: first } }]);
        expect(() => rooms.resumePlayer(code, token)).toThrowError(expect.objectContaining({ code: 'not_found' }));
        expect(() => rooms.claimPlayer(code, second)).toThrowError(expect.objectContaining({ code: 'player_connected' }));
        rooms.claimPlayer(code, first);
        rooms.acceptClaims(code);
        expect(broadcaster.claimResults).toHaveLength(2);
        expect(rooms.hostView(code).claims).toEqual([]);
      });
    });

    it('по таймеру заканчивает отсчёт и принимает позднее нажатие', async () => {
      const env = await inGame();
      const { rooms, code, clock, broadcaster } = env;
      const playerId = env.ids[0]!;
      await openQuestion(env);
      clock.advance(BUZZ_MS - 1);
      expect(rooms.screenView(code).phase).toMatchObject({ step: { kind: 'open' }, timer: { durationMs: BUZZ_MS } });
      clock.advance(1);
      expect(broadcaster.screens.at(-1)?.phase).toMatchObject({ step: { kind: 'open' }, timer: null, buzzTimedOut: true });
      expect(broadcaster.players.findLast((event) => event.playerId === playerId)?.view.phase)
        .toMatchObject({ button: 'open', timer: null, answers: null });
      expect(clock.pending).toBe(0);

      clock.advance(10_000);
      rooms.buzz(code, playerId);
      clock.advance(30);
      expect(rooms.playerView(code, playerId).phase).toMatchObject({ button: 'answering' });
      await rooms.hostAction(code, { type: 'reveal' });
      expect(() => rooms.buzz(code, playerId)).toThrowError(expect.objectContaining({ code: 'wrong_phase' }));
    });

    it('updateSettings в лобби: таймер никто-не-нажал и конец раунда берут новые значения', async () => {
      const env = setup();
      const { rooms, clock } = env;
      const { code, hostToken } = rooms.createRoom();
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      rooms.joinPlayer(code, 'Аня');
      await rooms.hostAction(code, { type: 'updateSettings', settings: { ...TEST_SETTINGS, buzzSec: 2, roundMin: 1 } });
      expect(rooms.hostView(code)).toMatchObject({ settings: { buzzSec: 2, roundMin: 1 } });
      await rooms.hostAction(code, { type: 'start' });
      await rooms.hostAction(code, { type: 'next' });
      expect(rooms.hostView(code).roundTimer).toMatchObject({ durationMs: 60000 });
      clock.advance(60000);
      expect(rooms.hostView(code).phase.kind).toBe('roundIntro');
      await rooms.hostAction(code, { type: 'next' });
      await rooms.hostAction(code, { type: 'pick', themeIndex: 0, questionIndex: 0 });
      await rooms.hostAction(code, { type: 'openButtons' });
      clock.advance(1999);
      expect(stepOf(rooms, code)).toBe('open');
      clock.advance(1);
      expect(rooms.screenView(code).phase).toMatchObject({ step: { kind: 'open' }, timer: null, buzzTimedOut: true });
      await rooms.hostAction(code, { type: 'reveal' });
      expect(stepOf(rooms, code)).toBe('reveal');
    });

    it('updateSettings в игре перепланирует таймер никто-не-нажал по новому buzzSec', async () => {
      const env = await inGame();
      const { rooms, code, clock } = env;
      await openQuestion(env);
      clock.advance(3000);
      await rooms.hostAction(code, { type: 'updateSettings', settings: { ...TEST_SETTINGS, buzzSec: 10 } });
      clock.advance(6999);
      expect(stepOf(rooms, code)).toBe('open');
      clock.advance(1);
      expect(rooms.screenView(code).phase).toMatchObject({ step: { kind: 'open' }, timer: null, buzzTimedOut: true });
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

    it('тот же state → нет рассылки', async () => {
      const env = await inGame();
      await openQuestion(env);
      env.broadcaster.clear();
      env.clock.fireAll(); // таймер сработал раньше срока: reducer вернул тот же state
      expect(stepOf(env.rooms, env.code)).toBe('open');
      expect(env.broadcaster.host).toEqual([]);
      expect(env.clock.pending).toBe(1);
      env.clock.advance(BUZZ_MS);
      expect(env.rooms.screenView(env.code).phase).toMatchObject({ step: { kind: 'open' }, timer: null, buzzTimedOut: true });
    });

    it('ошибки правил: pick вне табло → wrong_phase', async () => {
      const env = await inGame();
      await expect(env.rooms.hostAction(env.code, { type: 'pick', themeIndex: 0, questionIndex: 0 })).rejects.toMatchObject({ code: 'wrong_phase' });
    });

    it('ошибка в обработчике таймера логируется и не падает', async () => {
      const env = await inGame();
      await openQuestion(env);
      env.broadcaster.sendToHost = () => {
        throw new Error('boom');
      };
      expect(() => env.clock.advance(BUZZ_MS)).not.toThrow();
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
      await expect(env.rooms.hostAction(code, { type: 'start' })).rejects.toSatisfy((e) => codeOf(e) === 'pack_changed');
      expect(env.rooms.hostView(code).phase.kind).toBe('lobby');
    });

    it('playAgain очищает пакет и возвращает участников в лобби', async () => {
      const { rooms, code, ids, packs } = await inGame();
      const previous = rooms.hostView(code);
      await rooms.hostAction(code, { type: 'skipRound' });
      await rooms.hostAction(code, { type: 'skipRound' });
      await rooms.hostAction(code, { type: 'playAgain' });
      expect(rooms.hostView(code)).toMatchObject({
        phase: { kind: 'lobby' }, pack: null, players: previous.players, canUndo: false,
      });
      expect(rooms.screenView(code).phase.kind).toBe('lobby');
      for (const id of ids) expect(rooms.playerView(code, id).phase.kind).toBe('lobby');
      expect(packs.removed).toEqual(['p1']);
      await expect(rooms.hostAction(code, { type: 'start' })).rejects.toSatisfy(e => codeOf(e) === 'no_pack');
    });

    it('загрузка проверяет токен повторно и не заменяет пакет после захвата', async () => {
      const { rooms, packs } = setup();
      const { code, hostToken } = rooms.createRoom();
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      const importSiq = packs.importSiq;
      packs.importSiq = async (bytes) => {
        rooms.takeOver(code);
        return importSiq(bytes);
      };
      await expect(rooms.replacePack(hostToken, Uint8Array.of(2))).rejects.toSatisfy((e) => codeOf(e) === 'forbidden');
      expect(rooms.hostView(code).pack?.id).toBe('p1');
      expect(packs.removed).toEqual(['p2']);
    });

    it('черновик ставится снимком, прежний пакет убирается, правка черновика пакет не трогает', async () => {
      const env = setup();
      const snapshot = vi.fn((v: { id: string }) => Promise.resolve({ pack: { ...samplePack(), name: v.id }, media: [] }));
      const rooms = env.build({ drafts: { snapshot } });
      const { code, hostToken } = rooms.createRoom();
      rooms.joinPlayer(code, 'Аня');
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      const result = await rooms.replacePackFromDraft(hostToken, { id: 'p2', revision: 3 });
      expect(result.report.sourceVersion).toBe('draft');
      expect(snapshot).toHaveBeenCalledWith({ id: 'p2', revision: 3 });
      expect(rooms.hostView(code).pack).toEqual({ id: 'p2', name: 'Пакет p2' });
      expect(env.packs.removed).toEqual(['p1']);
      await rooms.hostAction(code, { type: 'start' });
      expect(snapshot).toHaveBeenCalledOnce();
    });

    it('ошибка снимка черновика не меняет пакет комнаты', async () => {
      const env = setup();
      const failure = Object.assign(new Error('revision_conflict'), { code: 'revision_conflict' });
      const rooms = env.build({ drafts: { snapshot: () => Promise.reject(failure) } });
      const { code, hostToken } = rooms.createRoom();
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      await expect(rooms.replacePackFromDraft(hostToken, { id: 'p2', revision: 1 })).rejects.toBe(failure);
      expect(rooms.hostView(code).pack?.id).toBe('p1');
      expect(env.packs.removed).toEqual([]);
    });

    it('черновик: чужой токен, вне лобби и во время импорта — отказ', async () => {
      const env = setup();
      const rooms = env.build({ drafts: { snapshot: (v) => Promise.resolve({ pack: { ...samplePack(), name: v.id }, media: [] }) } });
      const { code, hostToken } = rooms.createRoom();
      await expect(rooms.replacePackFromDraft('nope', { id: 'p2', revision: 1 })).rejects.toSatisfy((e) => codeOf(e) === 'forbidden');
      rooms.joinPlayer(code, 'Аня');
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      const importSiq = env.packs.importSiq;
      env.packs.importSiq = async (bytes) => {
        await expect(rooms.replacePackFromDraft(hostToken, { id: 'p2', revision: 1 })).rejects.toSatisfy((e) => codeOf(e) === 'pack_importing');
        return importSiq(bytes);
      };
      await rooms.replacePack(hostToken, Uint8Array.of(2));
      env.packs.importSiq = importSiq;
      await rooms.hostAction(code, { type: 'start' });
      await expect(rooms.replacePackFromDraft(hostToken, { id: 'p1', revision: 1 })).rejects.toSatisfy((e) => codeOf(e) === 'not_in_lobby');
      expect(rooms.hostView(code).pack?.id).toBe('p2');
    });

    it('во время замены блокируются повторная загрузка и запуск игры', async () => {
      const { rooms, packs } = setup();
      const { code, hostToken } = rooms.createRoom();
      rooms.joinPlayer(code, 'Аня');
      await rooms.replacePack(hostToken, Uint8Array.of(1));
      const importSiq = packs.importSiq;
      packs.importSiq = async (bytes) => {
        await expect(rooms.replacePack(hostToken, bytes)).rejects.toSatisfy((e) => codeOf(e) === 'pack_importing');
        await expect(rooms.hostAction(code, { type: 'start' })).rejects.toSatisfy((e) => codeOf(e) === 'pack_importing');
        return importSiq(bytes);
      };
      await rooms.replacePack(hostToken, Uint8Array.of(2));
      await rooms.hostAction(code, { type: 'start' });
      expect(rooms.hostView(code)).toMatchObject({ phase: { kind: 'roundIntro' }, pack: { id: 'p2' } });
      expect(packs.removed).toEqual(['p1']);
    });

  });
});
