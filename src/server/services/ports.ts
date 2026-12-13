import type { Pack } from '../../shared/pack/index.ts';
import type { HostAddresses, MediaCommand, MediaStatus, PackHistoryEntry, PackInfo, PackSummary, UploadPackResponse } from '../../shared/protocol/index.ts';
import type { HostView, PlayerView, RoomCode, ScreenView } from '../../shared/game/index.ts';
import type { ImportReport } from '../../shared/siq/index.ts';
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
  /** Уведомить игрока, что его удалили (`player:removed`). */
  notifyPlayerRemoved(code: RoomCode, playerId: string): void;
  /** Решение по запросу «Это я»: новый токен игрока или `null` — запрос снят. */
  sendClaimResult(code: RoomCode, claimId: string, result: { playerId: string; token: string } | null): void;
  /** Ссылка входа всем общим экранам комнаты (`screen:joinUrl`). */
  sendJoinUrlToScreens(code: RoomCode, joinUrl: string): void;
  sendMediaCommandToScreens(code: RoomCode, command: MediaCommand): void;
  sendMediaStatusToHost(code: RoomCode, status: MediaStatus): void;
}

export interface PackLibrary {
  history: {
    list(): Promise<PackHistoryEntry[]>;
    /** Бросает `ENOENT`, если `.siq` нет. */
    read(id: string): Promise<Uint8Array>;
    /** `inUse` — пакеты комнат: их `.siq` остаётся, удаляется только запись. */
    remove(id: string, inUse: ReadonlySet<string>): Promise<void>;
    clear(inUse: ReadonlySet<string>): Promise<void>;
  };
  recordPlayed(summary: PackSummary, at: number, inUse: ReadonlySet<string>): Promise<void>;
  info(id: string): Promise<PackInfo | null>;
  /** `media` — путь медиа → имя файла на диске, из него строятся адреса. */
  get(id: string): Promise<{ summary: PackSummary; pack: Pack; media: Record<string, string> } | null>;
  /** `true`, если пакет существовал. */
  remove(id: string): Promise<boolean>;
  /** Бросает `SiqImportError` при фатальной ошибке импорта. */
  importSiq(bytes: Uint8Array): Promise<{ summary: PackSummary; report: ImportReport }>;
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
}
