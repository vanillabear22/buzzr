import { createEditorService } from './services/EditorService.ts';
import { registerEditor } from './transport/editor.ts';
import { join } from 'node:path';
import { isSea } from 'node:sea';
import { parseArgs } from 'node:util';
import Fastify from 'fastify';
import { listAddresses } from './services/network.ts';
import { PackService } from './services/PackService.ts';
import { AiClient, createModel } from './services/ai/AiClient.ts';
import { AiLog } from './services/ai/AiLog.ts';
import { HostVoice } from './services/ai/HostVoice.ts';
import { JudgeService } from './services/ai/JudgeService.ts';
import { cryptoRandom, realScheduler, RoomService } from './services/RoomService.ts';
import { loadAiConfig } from './storage/AiConfigRepository.ts';
import { PackRepository } from './storage/PackRepository.ts';
import { GameHistoryRepository } from './storage/GameHistoryRepository.ts';
import { RoomRepository } from './storage/RoomRepository.ts';
import { SocketBroadcaster } from './transport/broadcaster.ts';
import { registerHttp } from './transport/http.ts';
import { registerSocket } from './transport/socket.ts';
import { openAppWindow, prepareSeaFiles, reopenRunning, seaPaths, showStartupError, stopWhenIdle } from './sea.ts';

const port = Number(process.env['PORT'] ?? 3000);
/** Порт в ссылке входа для телефонов: в `pnpm dev` это порт Vite (`--public-port 5173`). */
const { values: args } = parseArgs({ options: { 'public-port': { type: 'string' } }, strict: false });
const publicPort = Number(args['public-port'] ?? process.env['PUBLIC_PORT'] ?? port);
const sea = isSea() ? seaPaths() : undefined;
const clientDir = process.env['CLIENT_DIR'] ?? sea?.clientDir ?? 'dist/client';
const dataDir = process.env['DATA_DIR'] ?? sea?.dataDir ?? 'data';
/** Разрешить пульт ведущего не с этого компьютера (см. docs/adr/0004). */
const allowRemoteHost = process.env['BUZZR_ALLOW_REMOTE_HOST'] === '1';

// окно открывает главную: комнату ведущий создаёт сам, редактор доступен без неё
const appUrl = `http://localhost:${port}/`;

const app = Fastify({ logger: sea ? { file: sea.logFile } : true });

// CJS-бандл buzzr.exe не поддерживает top-level await
async function main(): Promise<void> {
  if (sea) {
    if (await reopenRunning(appUrl)) process.exit(0);
    prepareSeaFiles(sea);
  }
  const packs = new PackService(new PackRepository(join(dataDir, 'packs')));
  // комнаты прошлого запуска: без своего пакета не восстанавливаются; пакеты без комнат удаляются
  const roomStore = new RoomRepository(join(dataDir, 'rooms'), app.log);
  const restorable = [];
  for (const room of await roomStore.loadAll()) {
    if (room.state.pack && !(await packs.get(room.state.pack.id))) await roomStore.quarantine(room.state.code);
    else restorable.push(room);
  }
  await packs.init(new Set(restorable.flatMap((room) => (room.state.pack ? [room.state.pack.id] : []))));

  const broadcaster = new SocketBroadcaster();
  const editor = await createEditorService(join(dataDir, 'drafts'));
  const aiConfig = await loadAiConfig(join(dataDir, 'ai.json'), app.log);
  const aiLog = new AiLog(join(dataDir, 'ai-log'), app.log);
  aiLog.removeOld(Date.now());
  const ai = new AiClient({ model: aiConfig && createModel(aiConfig), apiKey: aiConfig?.apiKey, log: aiLog, logger: app.log });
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
    history: new GameHistoryRepository(join(dataDir, 'history', 'games'), app.log),
    drafts: editor,
    aiReady: () => ai.ready,
  });
  rooms.observe(new JudgeService(ai, rooms, app.log));
  const voice = new HostVoice({ ai, control: rooms, stage: broadcaster, scheduler: realScheduler, random: cryptoRandom.fraction, logger: app.log });
  rooms.observe(voice);
  rooms.restore(restorable);

  const io = registerSocket(app.server, { rooms, voice, logger: app.log, broadcaster, allowRemoteHost });
  app.addHook('preClose', () => {
    io.local.disconnectSockets(true);
  });
  app.addHook('onClose', async () => { await Promise.all([roomStore.flush(), aiLog.flush()]); });

  await registerHttp(app, { packs, hostPacks: rooms, clientDir }, { allowRemoteHost });
  await registerEditor(app, editor, rooms);
  await app.listen({ host: '0.0.0.0', port });
  const shutdown = (): void => {
    void app.close().then(() => process.exit(0)).catch((error: unknown) => {
      app.log.error(error);
      process.exit(1);
    });
  };
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, shutdown);
  // buzzr.exe без консоли: сервер живёт, пока открыто окно Buzzr
  if (sea && !openAppWindow(appUrl, shutdown)) stopWhenIdle(() => io.engine.clientsCount, shutdown);
}

main().catch((error: unknown) => {
  app.log.error(error);
  if (sea) showStartupError(error, port);
  process.exit(1);
});
