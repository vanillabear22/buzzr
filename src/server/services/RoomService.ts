import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  createLobby,
  reduce,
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
import { AppError, type Address, type HostAddresses, type PackSummary } from '../../shared/protocol/index.ts';
import type { Broadcaster, HostAuth, PackLibrary, RoomSave, SaveStore } from './ports.ts';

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
}

export const cryptoRandom: RoomRandom = {
  int: (max) => randomInt(max),
  token: () => randomBytes(24).toString('base64url'),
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
  /** Число открытых сокетов ведущего; комната без ведущего считается брошенной. */
  hostConnections: number;
  /** Очередь записи: сохранения одной комнаты идут строго по порядку. */
  saving: Promise<void>;
}

export class RoomService implements HostAuth {
  private readonly rooms = new Map<RoomCode, Room>();

  constructor(private readonly deps: RoomServiceDeps) {}

  /** Загружает сохранения; все участники считаются отключёнными, токены сохраняются. */
  async restore(): Promise<void> {
    for (const save of await this.deps.saves.loadAll()) {
      const { state } = save;
      if (this.rooms.has(state.code)) continue;
      const addresses = this.deps.addresses();
      this.rooms.set(state.code, {
        state: {
          ...state,
          players: state.players.map((player) => ({ ...player, connected: false })),
          // у зрителей нет токена: после перезапуска они входят заново, старые записи не нужны
          spectators: [],
        },
        hostToken: save.hostToken,
        playerTokens: new Map(Object.entries(save.playerTokens)),
        addresses,
        selected: addresses[0]?.address ?? 'localhost',
        connections: new Map(),
        hostConnections: 0,
        saving: Promise.resolve(),
      });
    }
  }

  isHostToken(token: string): boolean {
    for (const room of this.rooms.values()) {
      if (safeEqual(room.hostToken, token)) return true;
    }
    return false;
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
      hostConnections: 1,
      saving: Promise.resolve(),
    };
    this.rooms.set(code, room);
    this.persist(room);
    return { code, hostToken: room.hostToken };
  }

  resumeHost(code: RoomCode, hostToken: string): void {
    const room = this.requireRoom(code);
    if (!safeEqual(room.hostToken, hostToken)) throw notFound();
    room.hostConnections++;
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

  async selectPack(code: RoomCode, packId: string): Promise<void> {
    const room = this.requireRoom(code);
    const found = await this.deps.packs.get(packId);
    if (!found) throw new AppError('not_found', 'Пакет не найден.');
    this.run(room, { type: 'selectPack', at: this.deps.now(), pack: { id: found.summary.id, name: found.summary.name } });
    this.publish(room);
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

  listPacks(): Promise<PackSummary[]> {
    return this.deps.packs.list();
  }

  async deletePack(packId: string): Promise<void> {
    for (const room of this.rooms.values()) {
      if (room.hostConnections > 0 && room.state.pack?.id === packId) {
        throw new AppError('pack_in_use', 'Пакет выбран в активной комнате, удалить его нельзя.');
      }
    }
    if (!(await this.deps.packs.remove(packId))) throw new AppError('not_found', 'Пакет не найден.');
  }

  /** Сокет закрылся. Когда закрылся последний сокет: игрок помечается отключённым, зритель удаляется. */
  disconnect(who: Participant): void {
    const room = this.rooms.get(who.code);
    if (!room) return;
    if (who.role === 'host') {
      room.hostConnections = Math.max(0, room.hostConnections - 1);
      return;
    }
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
    return toHostView(this.requireRoom(code).state);
  }

  screenView(code: RoomCode): ScreenView {
    return toScreenView(this.requireRoom(code).state);
  }

  spectatorView(code: RoomCode): SpectatorView {
    return toSpectatorView(this.requireRoom(code).state);
  }

  playerView(code: RoomCode, playerId: string): PlayerView {
    const view = toPlayerView(this.requireRoom(code).state, playerId);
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

  /** Сохраняет комнату и рассылает каждой роли её view. */
  private publish(room: Room): void {
    this.persist(room);
    const { state } = room;
    const { broadcaster } = this.deps;
    broadcaster.sendToHost(state.code, toHostView(state));
    broadcaster.sendToScreens(state.code, toScreenView(state));
    broadcaster.sendToSpectators(state.code, toSpectatorView(state));
    for (const player of state.players) {
      const view = toPlayerView(state, player.id);
      if (view) broadcaster.sendToPlayer(state.code, player.id, view);
    }
  }

  private persist(room: Room): void {
    const data: RoomSave = {
      state: room.state,
      hostToken: room.hostToken,
      playerTokens: Object.fromEntries(room.playerTokens),
    };
    room.saving = room.saving
      .then(() => this.deps.saves.save(data.state.code, data))
      .catch((error: unknown) => {
        this.deps.logger.error({ err: error, code: data.state.code }, 'room save failed');
      });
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
