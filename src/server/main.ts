import { join } from 'node:path';
import { parseArgs } from 'node:util';
import Fastify from 'fastify';
import { listAddresses } from './services/network.ts';
import { PackService } from './services/PackService.ts';
import { cryptoRandom, realScheduler, RoomService } from './services/RoomService.ts';
import { PackRepository } from './storage/PackRepository.ts';
import { PackHistoryRepository } from './storage/PackHistoryRepository.ts';
import { RoomRepository } from './storage/RoomRepository.ts';
import { SocketBroadcaster } from './transport/broadcaster.ts';
import { registerHttp } from './transport/http.ts';
import { registerSocket } from './transport/socket.ts';

const port = Number(process.env['PORT'] ?? 3000);
/** Порт в ссылке входа для телефонов: в `pnpm dev` это порт Vite (`--public-port 5173`). */
const { values: args } = parseArgs({ options: { 'public-port': { type: 'string' } }, strict: false });
const publicPort = Number(args['public-port'] ?? process.env['PUBLIC_PORT'] ?? port);
const clientDir = process.env['CLIENT_DIR'] ?? 'dist/client';
const dataDir = process.env['DATA_DIR'] ?? 'data';
/** Разрешить пульт ведущего не с этого компьютера (см. docs/adr/0004). */
const allowRemoteHost = process.env['BUZZR_ALLOW_REMOTE_HOST'] === '1';

const app = Fastify({ logger: true });

const packs = new PackService(new PackRepository(join(dataDir, 'packs')), new PackHistoryRepository(join(dataDir, 'history'), app.log));
// комнаты прошлого запуска: без своего пакета не восстанавливаются; пакеты без комнат удаляются
const roomStore = new RoomRepository(join(dataDir, 'rooms'), app.log);
const restorable = [];
for (const room of await roomStore.loadAll()) {
  if (room.state.pack && !(await packs.get(room.state.pack.id))) await roomStore.quarantine(room.state.code);
  else restorable.push(room);
}
await packs.init(new Set(restorable.flatMap((room) => (room.state.pack ? [room.state.pack.id] : []))));

const broadcaster = new SocketBroadcaster();
const rooms = new RoomService({
  broadcaster,
  packs,
  now: Date.now,
  random: cryptoRandom,
  scheduler: realScheduler,
  addresses: listAddresses,
  publicPort,
  logger: app.log,
  store: roomStore,
});
rooms.restore(restorable);

const io = registerSocket(app.server, { rooms, logger: app.log, broadcaster, allowRemoteHost });
app.addHook('preClose', () => {
  io.local.disconnectSockets(true);
});
app.addHook('onClose', async () => roomStore.flush());

await registerHttp(app, { packs, hostPacks: rooms, clientDir }, { allowRemoteHost });
await app.listen({ host: '0.0.0.0', port });
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close().then(() => process.exit(0)).catch((error: unknown) => {
      app.log.error(error);
      process.exit(1);
    });
  });
}
