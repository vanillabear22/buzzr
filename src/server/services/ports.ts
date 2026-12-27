import type { Pack } from '../../shared/pack/index.ts';
import type { HostAddresses, MediaCommand, MediaStatus, PackInfo, PackSummary, ScreenMessage, ScreenRemark, UploadPackResponse } from '../../shared/protocol/index.ts';
import type { Action, GameRecord, GameSummary, HostView, PlayerView, RoomCode, ScreenView, State } from '../../shared/game/index.ts';
import type { ImportReport, MediaFile } from '../../shared/siq/index.ts';
import type { SavedRoom } from '../storage/RoomRepository.ts';

/** Сохранение комнат на диск (connection, З3). Не ждёт записи; ошибки — в лог. */
export interface RoomStore {
  save(room: SavedRoom): void;
  remove(code: RoomCode): void;
}

/**
 * Рассылка view. Реализация (transport) знает про сокеты и комнаты Socket.IO; RoomService — нет.
 * Отправка адресату без подключённых сокетов — не ошибка (сообщение теряется, view придёт при подключении).
 */
export interface Broadcaster {
  sendToHost(code: RoomCode, view: HostView): void;
  /** Всем общим экранам комнаты. */
  sendToScreens(code: RoomCode, view: ScreenView): void;
  sendToPlayer(code: RoomCode, playerId: string, view: PlayerView): void;
  sendAddressesToHost(code: RoomCode, addresses: HostAddresses): void;
  /** Уведомить игрока, что его больше нет в комнате (`player:removed`). */
  notifyPlayerRemoved(code: RoomCode, playerId: string): void;
  /** Решение по запросу «Это я»: новый токен игрока или `null` — запрос снят. */
  sendClaimResult(code: RoomCode, claimId: string, result: { playerId: string; token: string } | null): void;
  /** Ссылка входа всем общим экранам комнаты (`screen:joinUrl`). */
  sendJoinUrlToScreens(code: RoomCode, joinUrl: string): void;
  sendMediaCommandToScreens(code: RoomCode, command: MediaCommand): void;
  sendMediaStatusToHost(code: RoomCode, status: MediaStatus): void;
}

/** Кто следит за комнатами: получает состояние после каждого изменения и рассылки. */
export interface RoomObserver {
  changed(code: RoomCode, state: State): void;
  /** Комнату удалили. */
  closed(code: RoomCode): void;
}

/** Чем наблюдатель отвечает: действие проходит через правила, как любое другое. */
export interface RoomControl {
  now(): number;
  apply(code: RoomCode, action: Action): void;
}

/** Место ведущего на общих экранах: в состояние игры разговор не входит. */
export interface HostStage {
  sendMessageToScreens(code: RoomCode, message: ScreenMessage): void;
  sendRemarkToScreens(code: RoomCode, remark: ScreenRemark): void;
}

/** История законченных партий (packs, «История партий»). */
export interface GameHistory {
  save(record: GameRecord): Promise<void>;
  list(): Promise<GameSummary[]>;
  get(id: string): Promise<GameRecord | null>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

export interface PackLibrary {
  info(id: string): Promise<PackInfo | null>;
  /** `media` — путь медиа → имя файла на диске, из него строятся адреса. */
  get(id: string): Promise<{ summary: PackSummary; pack: Pack; media: Record<string, string> } | null>;
  /** `true`, если пакет существовал. */
  remove(id: string): Promise<boolean>;
  /** Бросает `SiqImportError` при фатальной ошибке импорта. */
  importSiq(bytes: Uint8Array): Promise<{ summary: PackSummary; report: ImportReport }>;
  /** Снимок черновика как пакет комнаты (packs, «Пакет из „Моих пакетов“»). */
  importDraft(snapshot: { pack: Pack; media: MediaFile[] }): Promise<{ summary: PackSummary; report: ImportReport }>;
}

/** Снимок черновика редактора: проверенный пакет и его медиа (pack-editor, «Передача в игру»). */
export interface DraftSnapshots {
  /** Бросает ошибку редактора: `not_found`, `revision_conflict`, `draft_invalid`. */
  snapshot(version: { id: string; revision: number }): Promise<{ pack: Pack; media: MediaFile[] }>;
}

/** Планировщик таймеров (в тестах подменяется фейком). */
export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** Проверка прав ведущего для HTTP-маршрутов (реализует RoomService). */
export interface HostPackUpload {
  /** `true`, если токен принадлежит ведущему какой-либо активной комнаты. */
  isHostToken(token: string): boolean;
  replacePack(token: string, bytes: Uint8Array): Promise<UploadPackResponse>;
  replacePackFromDraft(token: string, version: { id: string; revision: number }): Promise<UploadPackResponse>;
}
