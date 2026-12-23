import type { Caller } from './ack.ts';
import { CallError } from './ack.ts';
import type { RoomSummary } from '../../shared/protocol/index.ts';
import type { HostSession, PlayerSession, TokenStore } from './tokens.ts';

export type HostStart = {
  /** Код прежней комнаты, которой больше нет на сервере (сервер перезапускался). Иначе `null`. */
  lostRoom: string | null;
} & (
  | { session: HostSession }
  /** Своей комнаты нет, а на сервере есть другие: ведущий выбирает, взять одну или создать новую. */
  | { session: null; rooms: RoomSummary[] }
);

/**
 * Старт пульта: есть сохранённая комната — пробуем вернуться. Комнаты нет (`room_not_found`) или токен
 * не подошёл (`not_found`) — создаём новую; в первом случае сообщаем код пропавшей комнаты.
 * Другие ошибки (нет связи, сервер) не стирают токен: после переподключения попробуем снова.
 */
export async function bootstrapHost(call: Caller, store: TokenStore): Promise<HostStart> {
  const saved = store.getHost();
  let lostRoom: string | null = null;
  if (saved) {
    try {
      await call('host:resume', { code: saved.code, hostToken: saved.hostToken });
      return { session: saved, lostRoom: null };
    } catch (error) {
      if (!(error instanceof CallError) || (error.code !== 'not_found' && error.code !== 'room_not_found')) throw error;
      if (error.code === 'room_not_found') lostRoom = saved.code;
      store.clearHost();
    }
  }
  // список доступен только с loopback; любая ошибка — просто создаём новую комнату
  const rooms = await call('host:listRooms', {}).then((data) => data.rooms, () => []);
  if (rooms.length > 0) return { session: null, rooms, lostRoom };
  return { session: await createHostRoom(call, store), lostRoom };
}

export async function createHostRoom(call: Caller, store: TokenStore): Promise<HostSession> {
  const created = await call('room:create', {});
  store.setHost(created);
  return created;
}

/** Взять чужую комнату: прежний пульт вытесняется, сессия — наша. */
export async function takeOverRoom(call: Caller, store: TokenStore, code: string): Promise<HostSession> {
  const taken = await call('host:takeOver', { code });
  store.setHost(taken);
  return taken;
}

export type PlayerStart =
  | { kind: 'joined'; session: PlayerSession }
  | { kind: 'needs_name'; reason: 'new' | 'token_rejected' }
  /** Комнаты с этим кодом нет: код неверный или сервер перезапускался. */
  | { kind: 'room_closed' };

/** Старт телефона: есть токен — `player:resume`, иначе (или при отказе) форма имени. */
export async function startPlayer(call: Caller, store: TokenStore, code: string): Promise<PlayerStart> {
  const saved = store.getPlayer(code);
  if (!saved) return { kind: 'needs_name', reason: 'new' };
  try {
    await call('player:resume', { code, token: saved.token });
    return { kind: 'joined', session: saved };
  } catch (error) {
    if (!(error instanceof CallError) || (error.code !== 'not_found' && error.code !== 'room_not_found')) throw error;
    store.clearPlayer(code);
    return error.code === 'room_not_found' ? { kind: 'room_closed' } : { kind: 'needs_name', reason: 'token_rejected' };
  }
}

export async function joinAsPlayer(call: Caller, store: TokenStore, code: string, name: string): Promise<PlayerSession> {
  const session = await call('player:join', { code, name });
  store.setPlayer(code, session);
  store.setName(name);
  return session;
}

const RETRY_DELAYS_MS = [2000, 5000] as const;
const RETRY_STEADY_MS = 10000;

/** Задержка перед повтором после `failures`-й подряд неудачи: 2 с, 5 с, дальше раз в 10 с. */
export function retryDelay(failures: number): number {
  return RETRY_DELAYS_MS[failures - 1] ?? RETRY_STEADY_MS;
}
