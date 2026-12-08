import type { Caller } from './ack.ts';
import { CallError } from './ack.ts';
import type { HostSession, PlayerSession, TokenStore } from './tokens.ts';

/**
 * Старт пульта: есть сохранённая комната — пробуем вернуться, при `not_found` создаём новую.
 * Другие ошибки (нет связи, сервер) не стирают токен: после переподключения попробуем снова.
 */
export async function bootstrapHost(call: Caller, store: TokenStore): Promise<HostSession> {
  const saved = store.getHost();
  if (saved) {
    try {
      await call('host:resume', { code: saved.code, hostToken: saved.hostToken });
      return saved;
    } catch (error) {
      if (!(error instanceof CallError) || error.code !== 'not_found') throw error;
      store.clearHost();
    }
  }
  const created = await call('room:create', {});
  store.setHost(created);
  return created;
}

export type PlayerStart =
  | { kind: 'joined'; session: PlayerSession }
  | { kind: 'needs_name'; reason: 'new' | 'token_rejected' };

/** Старт телефона: есть токен — `player:resume`, иначе (или при отказе) форма имени. */
export async function startPlayer(call: Caller, store: TokenStore, code: string): Promise<PlayerStart> {
  const saved = store.getPlayer(code);
  if (!saved) return { kind: 'needs_name', reason: 'new' };
  try {
    await call('player:resume', { code, token: saved.token });
    return { kind: 'joined', session: saved };
  } catch (error) {
    if (!(error instanceof CallError) || error.code !== 'not_found') throw error;
    store.clearPlayer(code);
    return { kind: 'needs_name', reason: 'token_rejected' };
  }
}

export async function joinAsPlayer(call: Caller, store: TokenStore, code: string, name: string): Promise<PlayerSession> {
  const session = await call('player:join', { code, name });
  store.setPlayer(code, session);
  return session;
}

const RETRY_DELAYS_MS = [2000, 5000] as const;
const RETRY_STEADY_MS = 10000;

/** Задержка перед повтором после `failures`-й подряд неудачи: 2 с, 5 с, дальше раз в 10 с. */
export function retryDelay(failures: number): number {
  return RETRY_DELAYS_MS[failures - 1] ?? RETRY_STEADY_MS;
}
