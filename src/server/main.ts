import { join } from 'node:path';
import { parseArgs } from 'node:util';
import Fastify from 'fastify';
import { listAddresses } from './services/network.ts';
import { PackService } from './services/PackService.ts';
import { cryptoRandom, realScheduler, RoomService } from './services/RoomService.ts';
import { PackRepository } from './storage/PackRepository.ts';
import { PackHistoryRepository } from './storage/PackHistoryRepository.ts';
import { createSessionDirectory } from './storage/session-directory.ts';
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

const sessionDirectory = await createSessionDirectory(dataDir);
const packs = new PackService(new PackRepository(join(sessionDirectory.path, 'packs')), new PackHistoryRepository(join(dataDir, 'history'), app.log));
await packs.init();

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
});

const io = registerSocket(app.server, { rooms, logger: app.log, broadcaster, allowRemoteHost });
app.addHook('preClose', () => {
  io.local.disconnectSockets(true);
});
app.addHook('onClose', async () => sessionDirectory.close());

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
