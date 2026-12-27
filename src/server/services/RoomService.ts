import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  addRandomSpecials,
  autoHostMove,
  createLobby,
  gameResult,
  nextDeadline,
  reduce,
  screenMediaTarget,
  toHostView,
  toPlayerView,
  toScreenView,
  type Action,
  type HostView,
  type PlayerView,
  type RoomCode,
  type ScreenView,
  type State,
} from '../../shared/game/index.ts';
import { AppError, type RoomSummary, type Address, type HostAddresses, type HostIntent, type MediaCommand, type MediaStatus, type PackInfo, type ScreenPackPreview, type UploadPackResponse } from '../../shared/protocol/index.ts';
import type { PlayerIntent } from '../../shared/protocol/index.ts';
import type { SavedRoom } from '../storage/RoomRepository.ts';
import type { Broadcaster, DraftSnapshots, GameHistory, HostPackUpload, PackLibrary, RoomControl, RoomObserver, RoomStore, Scheduler } from './ports.ts';

export type Role = 'host' | 'screen' | 'player';

/** Кто подключён: `id` есть у игрока. */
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

interface RoomLogger {
  error(obj: object, msg: string): void;
}

export interface RoomServiceDeps {
  broadcaster: Broadcaster;
  packs: PackLibrary;
  now: () => number;
  random: RoomRandom;
  scheduler: Scheduler;
  /** Адреса этой машины, лучший первым (см. `listAddresses`). */
  addresses: () => Address[];
  /** Порт в ссылке входа (в dev — порт Vite). */
  publicPort: number;
  logger: RoomLogger;
  /** Куда сохранять комнаты; без него комнаты живут только в памяти. */
  store?: RoomStore;
  /** История законченных партий; без неё партии не сохраняются. */
  history?: GameHistory;
  /** Черновики редактора для «Моих пакетов»; без них пакет ставится только файлом. */
  drafts?: DraftSnapshots;
  /** Подключена ли модель: без неё автоведущего не включить. */
  aiReady: () => boolean;
}

interface Room {
  state: State;
  hostToken: string;
  /** token → playerId. */
  playerTokens: Map<string, string>;
  addresses: Address[];
  selected: string;
  /** Число открытых сокетов игрока; `connected: false` при 0. */
  connections: Map<string, number>;
  importingPack: boolean;
  /** Таймер `nextDeadline` → действие `timeout`. */
  deadlineTimer: unknown;
  /** Открытые сокеты пульта; при 0 через `HOST_GRACE_MS` игра встаёт на паузу. */
  hostSockets: number;
  /** Когда закрылся последний пульт: с этого момента считается пауза. */
  hostLeftAt: number;
  hostGoneTimer: unknown;
  /** Запросы «Это я»: не больше одного на игрока. */
  claims: { id: string; playerId: string }[];
  /** Последнее изменение состояния или подключение, мс. */
  lastActiveAt: number;
  /** Последние отправленные в историю итоги (JSON): одинаковые итоги второй раз не пишутся. */
  savedResult: string | null;
  /** Открытые сокеты общих экранов. */
  screenSockets: number;
  /** Отсчёт до удаления комнаты без подключений. */
  idleTimer: unknown;
}

/** Сколько ждать возврата пульта до паузы: обновление страницы (F5) паузы не вызывает. */
const HOST_GRACE_MS = 3000;
/** Комната без единого подключения столько времени удаляется. */
export const ROOM_IDLE_MS = 30 * 60_000;

export class RoomService implements HostPackUpload, RoomControl {
  private readonly rooms = new Map<RoomCode, Room>();
  private readonly observers: RoomObserver[] = [];

  constructor(private readonly deps: RoomServiceDeps) {}

  /** Подключать до `restore`: о восстановленных комнатах наблюдатель узнаёт там же. */
  observe(observer: RoomObserver): void {
    this.observers.push(observer);
  }

  apply(code: RoomCode, action: Action): void {
    this.dispatch(this.requireRoom(code), action);
  }

  isHostToken(token: string): boolean {
    return this.roomByHostToken(token) !== undefined;
  }

  createRoom(): { code: RoomCode; hostToken: string } {
    const code = this.uniqueCode();
    const room = this.newRoom(createLobby(code), this.deps.random.token(), null);
    this.rooms.set(code, room);
    this.persist(room);
    return { code, hostToken: room.hostToken };
  }

  /**
   * Комнаты с диска после перезапуска: все отключены, игра на паузе с момента последней записи (как без ведущего).
   * Партия автоведущего продолжается сразу: её отсчёты идут с того места, где их застала остановка сервера.
   * Возвращение — по тем же коду и токенам; без подключений комната удаляется через `ROOM_IDLE_MS`.
   */
  restore(saved: readonly SavedRoom[]): void {
    for (const item of saved) {
      const players = item.state.players.map((player) => ({ ...player, connected: false }));
      const auto = item.state.hostMode === 'auto';
      const paused = auto
        ? reduce({ ...item.state, players, pausedAt: item.savedAt }, { type: 'setHostConnected', at: this.deps.now(), connected: true })
        : reduce({ ...item.state, players }, { type: 'setHostConnected', at: item.savedAt, connected: false });
      if (!paused.ok) continue;
      const offline = reduce(paused.state, { type: 'setScreenConnected', at: auto ? this.deps.now() : item.savedAt, connected: false });
      if (!offline.ok) continue;
      const room = this.newRoom(offline.state, item.hostToken, item.selected);
      room.playerTokens = new Map(item.playerTokens);
      this.rooms.set(room.state.code, room);
      this.watchIdle(room);
      this.reschedule(room);
      this.notify(room.state.code, (observer) => observer.changed(room.state.code, room.state));
    }
  }

  private newRoom(state: State, hostToken: string, selected: string | null): Room {
    const addresses = this.deps.addresses();
    return {
      state,
      hostToken,
      playerTokens: new Map(),
      addresses,
      selected: addresses.some((item) => item.address === selected) && selected ? selected : addresses[0]?.address ?? 'localhost',
      connections: new Map(),
      importingPack: false,
      deadlineTimer: null,
      hostSockets: 0,
      hostLeftAt: 0,
      hostGoneTimer: null,
      claims: [],
      lastActiveAt: this.deps.now(),
      screenSockets: 0,
      idleTimer: null,
      savedResult: null,
    };
  }

  /** Активные комнаты, свежие первыми. */
  listRooms(): RoomSummary[] {
    return [...this.rooms.values()]
      .map(({ state, hostSockets, lastActiveAt }) => ({
        code: state.code,
        packName: state.pack?.name ?? null,
        phase: state.phase.kind,
        players: state.players.length,
        connectedPlayers: state.players.filter((p) => p.connected).length,
        hostConnected: hostSockets > 0,
        lastActiveAt,
      }))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
  }

  /** Захват комнаты: новый токен ведущего, прежний перестаёт действовать. */
  takeOver(code: RoomCode): { code: RoomCode; hostToken: string } {
    const room = this.requireRoom(code);
    room.hostToken = this.deps.random.token();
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
      this.persist(room);
      // ведущему адреса отправит вход, а у открытого экрана в QR остался бы пропавший адрес
      this.deps.broadcaster.sendJoinUrlToScreens(code, this.joinUrl(code));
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
    const room = this.requireRoom(code);
    room.screenSockets += 1;
    this.watchIdle(room);
    this.dispatch(room, { type: 'setScreenConnected', at: this.deps.now(), connected: true });
  }

  /** Первый из экранов показал вопрос до конца. Опоздавшее сообщение о прошлом вопросе — `wrong_phase`. */
  screenQuestionShown(code: RoomCode, context: string): void {
    this.requireMediaTarget(code, context);
    this.dispatch(this.requireRoom(code), { type: 'questionShown', at: this.deps.now() });
  }

  hostMediaCommand(code: RoomCode, command: MediaCommand): void {
    this.requireMediaTarget(code, command.context, command.type === 'enableSound' ? undefined : command.index);
    this.deps.broadcaster.sendMediaCommandToScreens(code, command);
  }

  screenMediaStatus(code: RoomCode, status: MediaStatus): void {
    this.requireMediaTarget(code, status.context, status.index);
    this.deps.broadcaster.sendMediaStatusToHost(code, status);
  }

  private requireMediaTarget(code: RoomCode, context: string, index?: number): void {
    const target = screenMediaTarget(this.requireRoom(code).state);
    if (target?.context !== context) throw new AppError('wrong_phase');
    if (index === undefined) return;
    const item = target.content[index];
    if (item?.kind !== 'audio' && item?.kind !== 'video') throw notFound();
  }

  joinPlayer(code: RoomCode, name: string): { playerId: string; token: string } {
    const room = this.requireRoom(code);
    const playerId = this.deps.random.token();
    this.run(room, { type: 'playerJoin', at: this.deps.now(), playerId, name });
    const token = this.deps.random.token();
    room.playerTokens.set(token, playerId);
    room.connections.set(playerId, 1);
    this.watchIdle(room);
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

  removePlayer(code: RoomCode, playerId: string): void {
    const room = this.requireRoom(code);
    this.run(room, { type: 'removePlayer', at: this.deps.now(), playerId });
    this.revokeTokens(room, playerId);
    room.connections.delete(playerId);
    this.dropClaims(room, playerId);
    this.publish(room);
    this.deps.broadcaster.notifyPlayerRemoved(code, playerId);
  }

  /** Отключённые игроки: на их место можно вернуться через «Это я». */
  claimablePlayers(code: RoomCode): { id: string; name: string; color: number }[] {
    return this.requireRoom(code).state.players.filter((p) => !p.connected).map(({ id, name, color }) => ({ id, name, color }));
  }

  /** Запрос ведущему «Это я». Возвращает id запроса: по нему придёт решение. */
  claimPlayer(code: RoomCode, playerId: string): { claimId: string } {
    const room = this.requireRoom(code);
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player) throw new AppError('player_not_found');
    if (player.connected) throw new AppError('player_connected');
    if (room.claims.some((claim) => claim.playerId === playerId)) throw new AppError('claim_pending');
    const claimId = this.deps.random.token();
    room.claims.push({ id: claimId, playerId });
    this.sendHostView(room);
    return { claimId };
  }

  /** Телефон с запросом отключился или ушёл в другую роль. */
  cancelClaim(code: RoomCode, claimId: string): void {
    const room = this.rooms.get(code);
    if (!room || !room.claims.some((claim) => claim.id === claimId)) return;
    room.claims = room.claims.filter((claim) => claim.id !== claimId);
    this.sendHostView(room);
  }

  /** Автоведущий подтверждает «Это я» сразу: спрашивать некого. */
  acceptClaims(code: RoomCode): void {
    const room = this.requireRoom(code);
    if (room.state.hostMode !== 'auto') return;
    for (const claim of [...room.claims]) this.resolveClaim(code, claim.id, true);
  }

  /** Подтверждение отзывает старые токены игрока и выдаёт новый; отказ снимает запрос. */
  resolveClaim(code: RoomCode, claimId: string, accept: boolean): void {
    const room = this.requireRoom(code);
    const claim = room.claims.find((item) => item.id === claimId);
    if (!claim) throw notFound();
    room.claims = room.claims.filter((item) => item !== claim);
    let result: { playerId: string; token: string } | null = null;
    if (accept) {
      this.revokeTokens(room, claim.playerId);
      const token = this.deps.random.token();
      room.playerTokens.set(token, claim.playerId);
      result = { playerId: claim.playerId, token };
      this.persist(room);
    }
    this.sendHostView(room);
    this.deps.broadcaster.sendClaimResult(code, claimId, result);
  }

  async packInfo(code: RoomCode): Promise<PackInfo | null> {
    const room = this.requireRoom(code);
    return room.state.pack ? this.deps.packs.info(room.state.pack.id) : null;
  }

  /** Краткие сведения о пакете для общего экрана: без списка тем и отчёта об импорте. */
  async screenPackPreview(code: RoomCode): Promise<ScreenPackPreview | null> {
    const pack = await this.packInfo(code);
    if (!pack) return null;
    const { rounds, themes, questions } = pack.report.stats;
    return {
      id: pack.summary.id,
      authors: pack.authors,
      tags: pack.tags,
      difficulty: pack.difficulty,
      description: pack.comment,
      logoUrl: pack.logoUrl,
      rounds,
      themes,
      questions,
    };
  }

  async replacePack(token: string, bytes: Uint8Array): Promise<UploadPackResponse> {
    const room = this.roomByHostToken(token);
    if (!room) throw new AppError('forbidden');
    return this.installPack(room, () => this.deps.packs.importSiq(bytes), token);
  }

  /** Снимок черновика как пакет комнаты (packs, «Пакет из „Моих пакетов“»). */
  async replacePackFromDraft(token: string, version: { id: string; revision: number }): Promise<UploadPackResponse> {
    const room = this.roomByHostToken(token);
    const drafts = this.deps.drafts;
    if (!room || !drafts) throw new AppError('forbidden');
    return this.installPack(room, async () => this.deps.packs.importDraft(await drafts.snapshot(version)), token);
  }

  /** Время сервера для сверки часов клиента. */
  now(): number { return this.deps.now(); }

  listHistory() { return this.deps.history?.list() ?? Promise.resolve([]); }
  async historyAnswers(id: string) {
    const record = await this.deps.history?.get(id);
    if (!record) throw new AppError('not_found');
    return record.answers;
  }
  async deleteHistoryGame(id: string) { await this.deps.history?.remove(id); }
  async clearHistory() { await this.deps.history?.clear(); }

  private async installPack(room: Room, load: () => ReturnType<PackLibrary['importSiq']>, token: string): Promise<UploadPackResponse> {
    if (room.state.phase.kind !== 'lobby') throw new AppError('not_in_lobby');
    if (room.importingPack) throw new AppError('pack_importing');

    room.importingPack = true;
    const previous = room.state.pack?.id;
    try {
      const { summary, report } = await load();
      try {
        if (this.roomByHostToken(token) !== room) throw new AppError('forbidden');
        this.run(room, { type: 'selectPack', at: this.deps.now(), pack: { id: summary.id, name: summary.name } });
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
        if (room.importingPack) throw new AppError('pack_importing');
        const ref = room.state.pack;
        if (!ref) throw new AppError('no_pack');
        const found = await this.deps.packs.get(ref.id);
        if (!found) throw new AppError('pack_not_found');
        if (room.importingPack || room.state.pack?.id !== ref.id) {
          throw new AppError('pack_changed');
        }
        const pack = intent.randomSpecials
          ? addRandomSpecials(found.pack, intent.randomSpecials, (max) => this.deps.random.int(max))
          : found.pack;
        this.dispatch(room, {
          type: 'startGame', at: this.deps.now(), pack, media: found.media,
          random: this.deps.random.fraction(), gameId: this.deps.random.token(),
        });
        return;
      }
      case 'playAgain': {
        const previous = room.state.pack;
        this.dispatch(room, { type: 'resetToLobby', at });
        if (previous) await this.removeUnusedPack(previous.id);
        return;
      }
      case 'next':
      case 'skipRound':
        this.dispatch(room, { type: intent.type, at, random: this.deps.random.fraction() });
        return;
      case 'setHostMode':
        if (intent.mode === 'auto' && !this.deps.aiReady()) throw new AppError('ai_not_configured');
        this.dispatch(room, { ...intent, at });
        this.acceptClaims(code);
        return;
      default:
        this.dispatch(room, { ...intent, at });
    }
  }

  playerAction(code: RoomCode, playerId: string, intent: PlayerIntent): void {
    const room = this.requireRoom(code);
    const at = this.deps.now();
    if (intent.type === 'groupStake' || intent.type === 'groupAnswer') {
      this.dispatch(room, { ...intent, playerId, at });
    } else {
      this.dispatch(room, { ...intent, by: playerId, at });
    }
  }

  buzz(code: RoomCode, playerId: string): void {
    this.dispatch(this.requireRoom(code), { type: 'buzz', at: this.deps.now(), playerId });
  }

  setAddress(code: RoomCode, address: string): void {
    const room = this.requireRoom(code);
    if (!room.addresses.some((item) => item.address === address)) {
      throw new AppError('address_not_found');
    }
    room.selected = address;
    this.persist(room);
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
      if (room.state.pack?.id === packId) return;
    }
    try {
      await this.deps.packs.remove(packId);
    } catch (error) {
      this.deps.logger.error({ err: error, packId }, 'unused pack removal failed');
    }
  }

  /** Сокет вошёл пультом. Если игра стояла без ведущего — пауза снимается. */
  hostEntered(code: RoomCode): void {
    const room = this.requireRoom(code);
    room.lastActiveAt = this.deps.now();
    room.hostSockets += 1;
    this.watchIdle(room);
    if (room.hostGoneTimer !== null) {
      this.deps.scheduler.clearTimeout(room.hostGoneTimer);
      room.hostGoneTimer = null;
    }
    if (room.state.pausedAt === null) return;
    this.run(room, { type: 'setHostConnected', at: this.deps.now(), connected: true });
    this.publish(room);
  }

  /**
   * Сокет закрылся. Когда закрылся последний сокет игрока, он помечается отключённым;
   * последний пульт — через `HOST_GRACE_MS` без возврата игра встаёт на паузу с момента закрытия.
   */
  disconnect(who: Participant): void {
    const room = this.rooms.get(who.code);
    if (!room) return;
    room.lastActiveAt = this.deps.now();
    try {
      this.closeSocket(room, who);
    } finally {
      this.watchIdle(room);
    }
  }

  private closeSocket(room: Room, who: Participant): void {
    if (who.role === 'screen') {
      room.screenSockets = Math.max(0, room.screenSockets - 1);
      if (room.screenSockets === 0) this.dispatch(room, { type: 'setScreenConnected', at: this.deps.now(), connected: false });
      return;
    }
    if (who.role === 'host') {
      room.hostSockets = Math.max(0, room.hostSockets - 1);
      if (room.hostSockets > 0) return;
      room.hostLeftAt = this.deps.now();
      room.hostGoneTimer = this.deps.scheduler.setTimeout(() => this.onHostGone(room), HOST_GRACE_MS);
      return;
    }
    if (who.role !== 'player' || !who.id) return;
    const left = (room.connections.get(who.id) ?? 0) - 1;
    if (left > 0) {
      room.connections.set(who.id, left);
      return;
    }
    room.connections.delete(who.id);
    if (!this.isMember(room.state, who.id)) return;
    this.run(room, { type: 'setConnected', at: this.deps.now(), id: who.id, connected: false });
    this.publish(room);
  }

  hostView(code: RoomCode): HostView {
    const room = this.requireRoom(code);
    return toHostView(room.state, this.deps.now(), room.claims);
  }

  screenView(code: RoomCode): ScreenView {
    return toScreenView(this.requireRoom(code).state, this.deps.now());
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
    if (!room) throw new AppError('room_not_found');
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
    return state.players.some((player) => player.id === id);
  }

  private addConnection(room: Room, id: string): void {
    const count = room.connections.get(id) ?? 0;
    room.connections.set(id, count + 1);
    this.watchIdle(room);
    if (count === 0) {
      this.run(room, { type: 'setConnected', at: this.deps.now(), id, connected: true });
      // игрок вернулся сам: запрос на его место больше не нужен
      this.dropClaims(room, id);
      this.publish(room);
    }
  }

  /** Без единого подключения запускается отсчёт до удаления комнаты; любое подключение его снимает. */
  private watchIdle(room: Room): void {
    let open = room.hostSockets + room.screenSockets;
    for (const count of room.connections.values()) open += count;
    if (open > 0) {
      if (room.idleTimer !== null) this.deps.scheduler.clearTimeout(room.idleTimer);
      room.idleTimer = null;
    } else if (room.idleTimer === null) {
      room.idleTimer = this.deps.scheduler.setTimeout(() => void this.deleteRoom(room), ROOM_IDLE_MS);
    }
  }

  /** Брошенная комната: таймеры, токены, файл и ставший ненужным пакет уходят вместе с ней. */
  private async deleteRoom(room: Room): Promise<void> {
    const { code } = room.state;
    if (this.rooms.get(code) !== room) return;
    for (const timer of [room.deadlineTimer, room.hostGoneTimer, room.idleTimer]) {
      if (timer !== null) this.deps.scheduler.clearTimeout(timer);
    }
    this.rooms.delete(code);
    this.deps.store?.remove(code);
    this.notify(code, (observer) => observer.closed(code));
    if (room.state.pack) await this.removeUnusedPack(room.state.pack.id);
  }

  /** Итоги законченной партии в историю, когда они изменились (конец игры, правка счёта, оценка). */
  private saveResult(room: Room): void {
    const { history } = this.deps;
    const record = history ? gameResult(room.state) : null;
    if (!history || !record) return;
    const json = JSON.stringify(record);
    if (json === room.savedResult) return;
    room.savedResult = json;
    // игра не ждёт диска: ошибка истории только в лог (И4)
    history.save(record).catch((error: unknown) => {
      this.deps.logger.error({ err: error }, 'game history write failed');
    });
  }

  private persist(room: Room): void {
    this.deps.store?.save({
      state: room.state,
      hostToken: room.hostToken,
      playerTokens: [...room.playerTokens],
      selected: room.selected,
      savedAt: this.deps.now(),
    });
  }

  private revokeTokens(room: Room, playerId: string): void {
    for (const [token, id] of room.playerTokens) {
      if (id === playerId) room.playerTokens.delete(token);
    }
  }

  /** Снимает запросы на место игрока; телефоны с запросом снова видят форму. Рассылку делает вызывающий. */
  private dropClaims(room: Room, playerId: string): void {
    const dropped = room.claims.filter((claim) => claim.playerId === playerId);
    room.claims = room.claims.filter((claim) => claim.playerId !== playerId);
    for (const claim of dropped) this.deps.broadcaster.sendClaimResult(room.state.code, claim.id, null);
  }

  private sendHostView(room: Room): void {
    this.deps.broadcaster.sendToHost(room.state.code, toHostView(room.state, this.deps.now(), room.claims));
  }

  /** Применяет действие к состоянию; ошибка правил становится `AppError`. Рассылка — в `publish`. */
  private run(room: Room, action: Action): void {
    const result = reduce(room.state, action);
    if (!result.ok) throw new AppError(result.error.code);
    room.state = result.state;
  }

  /** Применяет действие игры; если состояние не изменилось (та же ссылка) — без рассылки. */
  private dispatch(room: Room, action: Action): void {
    const before = room.state;
    this.run(room, action);
    if (room.state !== before) this.publish(room);
  }

  /** Рассылает каждой роли её view и перепланирует таймеры. */
  private publish(room: Room): void {
    this.broadcast(room);
    this.reschedule(room);
    this.notify(room.state.code, (observer) => observer.changed(room.state.code, room.state));
  }

  /** Сбой наблюдателя игру не останавливает. */
  private notify(code: RoomCode, tell: (observer: RoomObserver) => void): void {
    for (const observer of this.observers) {
      try {
        tell(observer);
      } catch (error) {
        this.deps.logger.error({ err: error, code }, 'room observer failed');
      }
    }
  }

  private broadcast(room: Room): void {
    const { state } = room;
    room.lastActiveAt = this.deps.now();
    this.persist(room);
    this.saveResult(room);
    const { broadcaster } = this.deps;
    const now = this.deps.now();
    broadcaster.sendToHost(state.code, toHostView(state, now, room.claims));
    broadcaster.sendToScreens(state.code, toScreenView(state, now));
    for (const player of state.players) {
      const view = toPlayerView(state, player.id, now);
      if (view) broadcaster.sendToPlayer(state.code, player.id, view);
    }
  }

  /** Один таймер: на «время вышло» (`nextDeadline`) или ход автоведущего, что раньше. */
  private reschedule(room: Room, minDelay = 0): void {
    const { scheduler, now } = this.deps;
    if (room.deadlineTimer !== null) scheduler.clearTimeout(room.deadlineTimer);
    room.deadlineTimer = null;

    const at = Math.min(nextDeadline(room.state)?.at ?? Infinity, autoHostMove(room.state)?.at ?? Infinity);
    if (at < Infinity) room.deadlineTimer = scheduler.setTimeout(() => this.onDeadline(room), Math.max(minDelay, at - now()));
  }

  private onDeadline(room: Room): void {
    room.deadlineTimer = null;
    const before = room.state;
    // таймеры перепланируются после любой обработки, иначе шаг со сроком сам не закончится
    let minDelay = 0;
    try {
      const at = this.deps.now();
      const random = this.deps.random.fraction();
      const auto = autoHostMove(before, random);
      // при равных сроках сначала «время вышло»
      const autoFirst = auto && auto.at <= at && auto.at < (nextDeadline(before)?.at ?? Infinity);
      this.dispatch(room, autoFirst ? { ...auto.move, at } : { type: 'timeout', at, random });
      // таймер сработал раньше срока (Date.now против монотонных таймеров): ставим заново, минимум через 1 мс
      if (room.state === before) minDelay = 1;
    } catch (error) {
      this.deps.logger.error({ err: error, code: room.state.code }, 'room timeout failed');
      minDelay = 1000; // не крутить сбойный таймер каждую миллисекунду
    }
    this.reschedule(room, minDelay);
  }

  private onHostGone(room: Room): void {
    room.hostGoneTimer = null;
    if (room.hostSockets > 0 || room.state.pausedAt !== null) return;
    try {
      this.dispatch(room, { type: 'setHostConnected', at: room.hostLeftAt, connected: false });
    } catch (error) {
      this.deps.logger.error({ err: error, code: room.state.code }, 'host pause failed');
    }
  }

}

function notFound(): AppError {
  return new AppError('not_found');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
