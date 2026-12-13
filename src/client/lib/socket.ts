import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/protocol/index.ts';
import { createCaller, type Send } from './ack.ts';
import { clockOffset } from './clock.ts';
import { useGameStore } from './store.ts';

/** Порядок generic-параметров на клиенте обратный серверному. */
export type BuzzrSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Тот же origin: в dev Vite проксирует `/socket.io`, в игре отдаёт сервер. */
export const socket: BuzzrSocket = io({ autoConnect: false });

const ACK_TIMEOUT_MS = 8000;

/** Типы Socket.IO проверяются при компиляции; здесь событие и payload уже типизированы в `Caller`. */
interface LooseEmitter {
  timeout(ms: number): { emitWithAck(event: string, payload: unknown): Promise<unknown> };
}

const send: Send = (event, payload) => (socket as unknown as LooseEmitter).timeout(ACK_TIMEOUT_MS).emitWithAck(event, payload);

/** Типизированный вызов события с разбором ack. */
export const call = createCaller(send);

let started = false;

/** Замер RTT после каждого подключения; без ответа остаётся грубый сдвиг по view. */
async function syncClock(): Promise<void> {
  const sentAt = Date.now();
  try {
    const { serverNow } = await call('clock:sync', {});
    if (socket.connected) useGameStore.getState().setClockOffset(clockOffset(serverNow, sentAt, Date.now()));
  } catch {
    // нет ответа — отсчёты идут по сдвигу из view
  }
}

/** Подписывает сокет на стор и подключает его. Вызывать один раз при старте приложения. */
export function startConnection(): void {
  if (started) return;
  started = true;
  const store = useGameStore.getState();
  socket.on('connect', () => {
    store.setConnected(true);
    void syncClock();
  });
  socket.on('disconnect', () => store.setConnected(false));
  socket.on('view:host', (view) => store.setHost(view));
  socket.on('host:addresses', (addresses) => store.setAddresses(addresses));
  socket.on('view:screen', (view) => store.setScreen(view));
  socket.on('screen:joinUrl', ({ joinUrl }) => store.setJoinUrl(joinUrl));
  socket.on('view:player', (view) => store.setPlayer(view));
  socket.on('player:removed', () => store.markRemoved());
  socket.on('host:replaced', () => store.setHostReplaced(true));
  socket.connect();
}
