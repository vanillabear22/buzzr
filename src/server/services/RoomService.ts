import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  ROOM_CODE_ALPHABET,
  FALSE_START_PENALTY_MS,
  ROOM_CODE_LENGTH,
  createLobby,
  nextDeadline,
  reduce,
  resumeAfterRestart,
  toHostView,
  toPlayerView,
  toScreenView,
  toSpectatorView,
  type Action,
  type HostView,
  type PlayerView,
  type RoomCode,
  type ScreenView,
  type SpectatorView,
  type State,
} from '../../shared/game/index.ts';
import { AppError, type Address, type HostAddresses, type HostIntent, type PackInfo, type UploadPackResponse } from '../../shared/protocol/index.ts';
import type { PlayerIntent } from '../../shared/protocol/index.ts';
import type { Broadcaster, HostPackUpload, PackLibrary, RoomSave, SaveStore, Scheduler } from './ports.ts';

export type Role = 'host' | 'screen' | 'player' | 'spectator';

/** Кто подключён: `id` есть у игрока и зрителя. */
export interface Participant {
  code: RoomCode;
  role: Role;
  id?: string | undefined;
}

/** Источник случайности для кодов, id и токенов (в тестах подменяется). */
export interface RoomRandom {
  /** Целое в [0, max). */
  int(max: number): number;
  /** Непредсказуемая строка для токенов и id. */
  token(): string;
  /** Дробное число в [0, 1) для игровых действий. */
  fraction(): number;
}

export const cryptoRandom: RoomRandom = {
  int: (max) => randomInt(max),
  token: () => randomBytes(24).toString('base64url'),
  fraction: () => randomInt(2 ** 32) / 2 ** 32,
};

export const realScheduler: Scheduler = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

export interface RoomLogger {
  error(obj: object, msg: string): void;
}

export interface RoomServiceDeps {
  broadcaster: Broadcaster;
  packs: PackLibrary;
  saves: SaveStore;
  now: () => number;
  random: RoomRandom;
  scheduler: Scheduler;
  /** Адреса этой машины, лучший первым (см. `listAddresses`). */
  addresses: () => Address[];
  /** Порт в ссылке входа (в dev — порт Vite). */
  publicPort: number;
  logger: RoomLogger;
}

interface Room {
  state: State;
  hostToken: string;
  /** token → playerId. */
  playerTokens: Map<string, string>;
  addresses: Address[];
  selected: string;
  /** Число открытых сокетов игрока/зрителя; `connected: false` при 0. */
  connections: Map<string, number>;
  /** Идущая запись; пока она не закончилась, новые состояния копятся в `pendingSave` (остаётся самое свежее). */
  writing: Promise<void> | null;
  pendingSave: RoomSave | null;
  savedPackId: string | null;
  importingPack: boolean;
  /** Таймер `nextDeadline` → действие `timeout`. */
  deadlineTimer: unknown;
  /** Таймер переразсылки views, когда у фальстартера кончается штраф. */
  penaltyTimer: unknown;
}

export class RoomService implements HostPackUpload {
  private readonly rooms = new Map<RoomCode, Room>();

  constructor(private readonly deps: RoomServiceDeps) {}

  /** Загружает сохранения; все участники считаются отключёнными, токены сохраняются. */
  async restore(): Promise<void> {
    const { active, expiredPackIds } = await this.deps.saves.loadAll();
    for (const save of active) {
      const { state } = save;
      if (this.rooms.has(state.code)) continue;
      const addresses = this.deps.addresses();
      this.rooms.set(state.code, {
        // таймеры открытых кнопок и ответа отсчитываются заново: пока сервер лежал, никто не мог нажать
        state: resumeAfterRestart(
          {
            ...state,
            players: state.players.map((player) => ({ ...player, connected: false })),
            // у зрителей нет токена: после перезапуска они входят заново, старые записи не нужны
            spectators: [],
          },
          this.deps.now(),
        ),
        hostToken: save.hostToken,
        playerTokens: new Map(Object.entries(save.playerTokens)),
        addresses,
        selected: addresses[0]?.address ?? 'localhost',
        connections: new Map(),
        writing: null,
        pendingSave: null,
        savedPackId: state.pack?.id ?? null,
        importingPack: false,
        deadlineTimer: null,
        penaltyTimer: null,
      });
      const room = this.rooms.get(state.code);
      if (room) this.reschedule(room);
    }
    for (const packId of expiredPackIds) await this.removeUnusedPack(packId);
  }

  isHostToken(token: string): boolean {
    return this.roomByHostToken(token) !== undefined;
  }

  createRoom(): { code: RoomCode; hostToken: string } {
    const code = this.uniqueCode();
    const addresses = this.deps.addresses();
    const room: Room = {
      state: createLobby(code),
      hostToken: this.deps.random.token(),
      playerTokens: new Map(),
      addresses,
      selected: addresses[0]?.address ?? 'localhost',
      connections: new Map(),
      writing: null,
      pendingSave: null,
      savedPackId: null,
      importingPack: false,
      deadlineTimer: null,
      penaltyTimer: null,
    };
    this.rooms.set(code, room);
    this.persist(room);
    return { code, hostToken: room.hostToken };
  }

  resumeHost(code: RoomCode, hostToken: string): void {
    const room = this.requireRoom(code);
    if (!safeEqual(room.hostToken, hostToken)) throw notFound();
    const addresses = this.deps.addresses();
    room.addresses = addresses;
    if (!addresses.some((item) => item.address === room.selected)) {
      room.selected = addresses[0]?.address ?? 'localhost';
    }
  }

  /** Токен игрока (для повторного ответа на двойной `player:join` с того же сокета). */
  playerToken(code: RoomCode, playerId: string): string {
    const room = this.requireRoom(code);
    for (const [token, id] of room.playerTokens) {
      if (id === playerId) return token;
    }
    throw notFound();
  }

  joinScreen(code: RoomCode): void {
    this.requireRoom(code);
  }

  joinPlayer(code: RoomCode, name: string): { playerId: string; token: string } {
    const room = this.requireRoom(code);
    const playerId = this.deps.random.token();
    this.run(room, { type: 'playerJoin', at: this.deps.now(), playerId, name });
    const token = this.deps.random.token();
    room.playerTokens.set(token, playerId);
    room.connections.set(playerId, 1);
    this.publish(room);
    return { playerId, token };
  }

  resumePlayer(code: RoomCode, token: string): { playerId: string } {
    const room = this.requireRoom(code);
    const playerId = this.findPlayerByToken(room, token);
    if (!playerId) throw notFound();
    this.addConnection(room, playerId);
    return { playerId };
  }

  joinSpectator(code: RoomCode, name: string): { spectatorId: string } {
    const room = this.requireRoom(code);
    const spectatorId = this.deps.random.token();
    this.run(room, { type: 'spectatorJoin', at: this.deps.now(), spectatorId, name });
    room.connections.set(spectatorId, 1);
    this.publish(room);
    return { spectatorId };
  }

  removePlayer(code: RoomCode, playerId: string): void {
    const room = this.requireRoom(code);
    this.run(room, { type: 'removePlayer', at: this.deps.now(), playerId });
    for (const [token, id] of room.playerTokens) {
      if (id === playerId) room.playerTokens.delete(token);
    }
    room.connections.delete(playerId);
    this.publish(room);
    this.deps.broadcaster.notifyPlayerRemoved(code, playerId);
  }

  async packInfo(code: RoomCode): Promise<PackInfo | null> {
    const room = this.requireRoom(code);
    return room.state.pack ? this.deps.packs.info(room.state.pack.id) : null;
  }

  async replacePack(token: string, bytes: Uint8Array): Promise<UploadPackResponse> {
    const room = this.roomByHostToken(token);
    if (!room) throw new AppError('forbidden', 'Загружать пакеты может только ведущий.');
    if (room.state.phase.kind !== 'lobby') throw new AppError('not_in_lobby', 'Пакет можно заменить только в лобби.');
    if (room.importingPack) throw new AppError('wrong_phase', 'Дождитесь окончания загрузки пакета.');

    room.importingPack = true;
    const previous = room.state.pack?.id;
    try {
      const { summary, report } = await this.deps.packs.importSiq(bytes);
      try {
        await this.savePackSelection(room, { id: summary.id, name: summary.name });
      } catch (error) {
        await this.removeUnusedPack(summary.id);
        throw error;
      }
      this.broadcast(room);
      if (previous && previous !== summary.id) await this.removeUnusedPack(previous);
      return { pack: summary, report };
    } finally {
      room.importingPack = false;
    }
  }

  /** Действие ведущего. `start` подгружает пакет из библиотеки. */
  async hostAction(code: RoomCode, intent: HostIntent): Promise<void> {
    const room = this.requireRoom(code);
    const at = this.deps.now();
    switch (intent.type) {
      case 'start': {
        if (room.importingPack) throw new AppError('wrong_phase', 'Дождитесь окончания загрузки пакета.');
        const ref = room.state.pack;
        if (!ref) throw new AppError('no_pack', 'Сначала выберите пакет.');
        const found = await this.deps.packs.get(ref.id);
        if (!found) throw new AppError('not_found', 'Пакет не найден.');
        if (room.importingPack || room.state.pack?.id !== ref.id) {
          throw new AppError('wrong_phase', 'Пакет загружается или изменился, попробуйте начать игру ещё раз.');
        }
        this.dispatch(room, { type: 'startGame', at: this.deps.now(), pack: found.pack, random: this.deps.random.fraction() });
        return;
      }
      case 'pick':
        this.dispatch(room, { type: 'pick', at, themeIndex: intent.themeIndex, questionIndex: intent.questionIndex });
        return;
      case 'playAgain':
        this.dispatch(room, { type: 'resetToLobby', at });
        return;
      default:
        this.dispatch(room, { ...intent, at });
    }
  }

  playerAction(code: RoomCode, playerId: string, intent: PlayerIntent): void {
    const room = this.requireRoom(code);
    const at = this.deps.now();
    if (intent.type === 'finalStake' || intent.type === 'finalAnswer') {
      this.dispatch(room, { ...intent, playerId, at });
    } else {
      this.dispatch(room, { ...intent, by: playerId, at });
    }
  }

  pick(code: RoomCode, playerId: string, themeIndex: number, questionIndex: number): void {
    this.dispatch(this.requireRoom(code), { type: 'pick', at: this.deps.now(), playerId, themeIndex, questionIndex });
  }

  buzz(code: RoomCode, playerId: string): void {
    this.dispatch(this.requireRoom(code), { type: 'buzz', at: this.deps.now(), playerId });
  }

  setAddress(code: RoomCode, address: string): void {
    const room = this.requireRoom(code);
    if (!room.addresses.some((item) => item.address === address)) {
      throw new AppError('not_found', 'Такого адреса нет в списке.');
    }
    room.selected = address;
    const addresses = this.hostAddresses(code);
    this.deps.broadcaster.sendAddressesToHost(code, addresses);
    this.deps.broadcaster.sendJoinUrlToScreens(code, addresses.joinUrl);
  }

  private roomByHostToken(token: string): Room | undefined {
    for (const room of this.rooms.values()) {
      if (safeEqual(room.hostToken, token)) return room;
    }
    return undefined;
  }

  private async removeUnusedPack(packId: string): Promise<void> {
    for (const room of this.rooms.values()) {
      if (room.state.pack?.id === packId || room.savedPackId === packId) return;
    }
    try {
      await this.deps.packs.remove(packId);
    } catch (error) {
      this.deps.logger.error({ err: error, packId }, 'unused pack removal failed');
    }
  }

  /** Сокет закрылся. Когда закрылся последний сокет: игрок помечается отключённым, зритель удаляется. */
  disconnect(who: Participant): void {
    const room = this.rooms.get(who.code);
    if (!room) return;
    if ((who.role !== 'player' && who.role !== 'spectator') || !who.id) return;
    const left = (room.connections.get(who.id) ?? 0) - 1;
    if (left > 0) {
      room.connections.set(who.id, left);
      return;
    }
    room.connections.delete(who.id);
    if (!this.isMember(room.state, who.id)) return;
    if (who.role === 'spectator') {
      this.run(room, { type: 'removeSpectator', at: this.deps.now(), spectatorId: who.id });
    } else {
      this.run(room, { type: 'setConnected', at: this.deps.now(), id: who.id, connected: false });
    }
    this.publish(room);
  }

  hostView(code: RoomCode): HostView {
    return toHostView(this.requireRoom(code).state, this.deps.now());
  }

  screenView(code: RoomCode): ScreenView {
    return toScreenView(this.requireRoom(code).state, this.deps.now());
  }

  spectatorView(code: RoomCode): SpectatorView {
    return toSpectatorView(this.requireRoom(code).state, this.deps.now());
  }

  playerView(code: RoomCode, playerId: string): PlayerView {
    const view = toPlayerView(this.requireRoom(code).state, playerId, this.deps.now());
    if (!view) throw notFound();
    return view;
  }

  joinUrl(code: RoomCode): string {
    return this.hostAddresses(code).joinUrl;
  }

  hostAddresses(code: RoomCode): HostAddresses {
    const room = this.requireRoom(code);
    return {
      addresses: room.addresses,
      selected: room.selected,
      joinUrl: `http://${room.selected}:${this.deps.publicPort}/join/${code}`,
    };
  }

  private requireRoom(code: RoomCode): Room {
    const room = this.rooms.get(code);
    if (!room) throw notFound();
    return room;
  }

  private uniqueCode(): RoomCode {
    for (;;) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[this.deps.random.int(ROOM_CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
  }

  private findPlayerByToken(room: Room, token: string): string | undefined {
    for (const [known, playerId] of room.playerTokens) {
      if (safeEqual(known, token)) return playerId;
    }
    return undefined;
  }

  private isMember(state: State, id: string): boolean {
    return state.players.some((player) => player.id === id) || state.spectators.some((spectator) => spectator.id === id);
  }

  private addConnection(room: Room, id: string): void {
    const count = room.connections.get(id) ?? 0;
    room.connections.set(id, count + 1);
    if (count === 0) {
      this.run(room, { type: 'setConnected', at: this.deps.now(), id, connected: true });
      this.publish(room);
    }
  }

  /** Применяет действие к состоянию; ошибка правил становится `AppError`. Сохранение и рассылка — в `publish`. */
  private run(room: Room, action: Action): void {
    const result = reduce(room.state, action);
    if (!result.ok) throw new AppError(result.error.code, result.error.message);
    room.state = result.state;
  }

  /** Применяет действие игры; если состояние не изменилось (та же ссылка) — ни записи, ни рассылки. */
  private dispatch(room: Room, action: Action): void {
    const before = room.state;
    this.run(room, action);
    if (room.state !== before) this.publish(room);
  }

  /** Сохраняет комнату, рассылает каждой роли её view и перепланирует таймеры. */
  private publish(room: Room): void {
    this.persist(room);
    this.broadcast(room);
    this.reschedule(room);
  }

  private broadcast(room: Room): void {
    const { state } = room;
    const { broadcaster } = this.deps;
    const now = this.deps.now();
    broadcaster.sendToHost(state.code, toHostView(state, now));
    broadcaster.sendToScreens(state.code, toScreenView(state, now));
    broadcaster.sendToSpectators(state.code, toSpectatorView(state, now));
    for (const player of state.players) {
      const view = toPlayerView(state, player.id, now);
      if (view) broadcaster.sendToPlayer(state.code, player.id, view);
    }
  }

  /** Один таймер по `nextDeadline` и один — на конец штрафа фальстарта. */
  private reschedule(room: Room, minDelay = 0): void {
    const { scheduler, now } = this.deps;
    if (room.deadlineTimer !== null) scheduler.clearTimeout(room.deadlineTimer);
    if (room.penaltyTimer !== null) scheduler.clearTimeout(room.penaltyTimer);
    room.deadlineTimer = null;
    room.penaltyTimer = null;

    const deadline = nextDeadline(room.state);
    if (deadline) {
      room.deadlineTimer = scheduler.setTimeout(() => this.onDeadline(room), Math.max(minDelay, deadline.at - now()));
    }
    const penaltyEnd = this.penaltyEnd(room.state);
    if (penaltyEnd !== null && penaltyEnd > now()) {
      room.penaltyTimer = scheduler.setTimeout(() => this.onPenaltyEnd(room), penaltyEnd - now());
    }
  }

  /** Момент, когда у фальстартера открытого шага кончается штраф (view зависит от времени). */
  private penaltyEnd(state: State): number | null {
    const { phase } = state;
    if (phase.kind !== 'question' || phase.step.kind !== 'open') return null;
    if (Object.keys(phase.step.falseStarts).length === 0) return null;
    return phase.step.openedAt + FALSE_START_PENALTY_MS;
  }

  private onDeadline(room: Room): void {
    room.deadlineTimer = null;
    try {
      const before = room.state;
      this.dispatch(room, { type: 'timeout', at: this.deps.now(), random: this.deps.random.fraction() });
      // таймер сработал раньше срока (Date.now против монотонных таймеров): ставим заново, минимум через 1 мс
      if (room.state === before) this.reschedule(room, 1);
    } catch (error) {
      this.deps.logger.error({ err: error, code: room.state.code }, 'room timeout failed');
    }
  }

  private onPenaltyEnd(room: Room): void {
    room.penaltyTimer = null;
    const end = this.penaltyEnd(room.state);
    // таймер мог сработать на миллисекунду раньше срока: переставляем, а не рассылаем устаревший view
    if (end !== null && end > this.deps.now()) {
      room.penaltyTimer = this.deps.scheduler.setTimeout(() => this.onPenaltyEnd(room), end - this.deps.now());
      return;
    }
    this.broadcast(room);
  }

  private snapshot(room: Room, state = room.state): RoomSave {
    return {
      state,
      hostToken: room.hostToken,
      playerTokens: Object.fromEntries(room.playerTokens),
    };
  }

  /** Запись «последнее побеждает»: пока идёт запись, промежуточные состояния пропускаются. Порядок сохраняется. */
  private persist(room: Room): void {
    room.pendingSave = this.snapshot(room);
    room.writing ??= this.drain(room);
  }

  /** Подтверждает новый пакет на диске до изменения view и сохраняет пришедшие за это время действия. */
  private async savePackSelection(room: Room, pack: NonNullable<State['pack']>): Promise<void> {
    while (room.writing) await room.writing;
    const result = reduce(room.state, { type: 'selectPack', at: this.deps.now(), pack });
    if (!result.ok) throw new AppError(result.error.code, result.error.message);

    const data = this.snapshot(room, result.state);
    const saving = Promise.resolve().then(() => this.deps.saves.save(data.state.code, data));
    room.writing = saving.catch(() => undefined);
    try {
      await saving;
      room.savedPackId = pack.id;
      room.state = { ...room.state, pack };
    } finally {
      room.writing = null;
      // Действия в лобби могли прийти во время записи. В их снимках ещё был прежний пакет.
      if (room.pendingSave) this.persist(room);
    }
  }

  private async drain(room: Room): Promise<void> {
    try {
      for (let data = room.pendingSave; data; data = room.pendingSave) {
        room.pendingSave = null;
        try {
          await this.deps.saves.save(data.state.code, data);
          room.savedPackId = data.state.pack?.id ?? null;
        } catch (error) {
          this.deps.logger.error({ err: error, code: data.state.code }, 'room save failed');
        }
      }
    } finally {
      room.writing = null;
    }
  }
}

function notFound(): AppError {
  return new AppError('not_found', 'Комната или участник не найдены.');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
