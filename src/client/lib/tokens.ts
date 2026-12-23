import { z } from 'zod';
import { PlayerName } from '../../shared/game/index.ts';

/** Хранилище токенов сессии. Токены выдаёт сервер, клиент только сохраняет их в localStorage. */
const HOST_KEY = 'buzzr:host';
const playerKey = (code: string) => `buzzr:player:${code}`;
/** Последнее введённое имя игрока: подставляется в форму входа в любой комнате. */
const NAME_KEY = 'buzzr:name';

const HostSession = z.object({ code: z.string().min(1), hostToken: z.string().min(1) });
export type HostSession = z.infer<typeof HostSession>;

const PlayerSession = z.object({ playerId: z.string().min(1), token: z.string().min(1) });
export type PlayerSession = z.infer<typeof PlayerSession>;

/** Минимальный интерфейс Storage: в тестах подставляется Map-реализация. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface TokenStore {
  getHost(): HostSession | null;
  setHost(session: HostSession): void;
  clearHost(): void;
  getPlayer(code: string): PlayerSession | null;
  setPlayer(code: string, session: PlayerSession): void;
  clearPlayer(code: string): void;
  getName(): string | null;
  setName(name: string): void;
}

function read<T>(storage: KeyValueStorage, key: string, schema: z.ZodType<T>): T | null {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return null;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Ошибки хранилища (приватный режим, переполнение) не должны ронять игру: сессия просто не переживёт перезагрузку. */
function write(storage: KeyValueStorage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function remove(storage: KeyValueStorage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function createTokenStore(storage: KeyValueStorage): TokenStore {
  return {
    getHost: () => read(storage, HOST_KEY, HostSession),
    setHost: (session) => write(storage, HOST_KEY, session),
    clearHost: () => remove(storage, HOST_KEY),
    getPlayer: (code) => read(storage, playerKey(code), PlayerSession),
    setPlayer: (code, session) => write(storage, playerKey(code), session),
    clearPlayer: (code) => remove(storage, playerKey(code)),
    getName: () => read(storage, NAME_KEY, PlayerName),
    setName: (name) => write(storage, NAME_KEY, name),
  };
}
