import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { RoomCode } from '../../shared/game/index.ts';
import {
  AppError,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '../../shared/protocol/index.ts';
import type { Participant, RoomService } from '../services/RoomService.ts';
import { isLocalMachine, isLoopback } from './loopback.ts';
import { SocketBroadcaster, rooms as roomNames, type SocketData } from './broadcaster.ts';
import { handle, type HandleLogger, type InterServerEvents, type TypedServer } from './handle.ts';

export type { SocketData } from './broadcaster.ts';

export interface SocketDeps {
  rooms: RoomService;
  /** ИИ-ведущий: принимает сообщения игроков. */
  voice: { say(code: RoomCode, playerId: string, text: string): void };
  logger: HandleLogger;
  /** Тот же экземпляр, что передан в RoomService. */
  broadcaster: SocketBroadcaster;
  /** `BUZZR_ALLOW_REMOTE_HOST=1`: пульт ведущего можно открывать не только на компьютере с сервером. */
  allowRemoteHost: boolean;
}

export function registerSocket(httpServer: HttpServer, deps: SocketDeps): TypedServer<SocketData> {
  const { rooms, voice, logger, broadcaster, allowRemoteHost } = deps;
  // ping и ожидание по 5 с: оборванный телефон помечается отключённым за ~10 с, а не за ~45
  const io = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(httpServer, {
    pingInterval: 5000,
    pingTimeout: 5000,
  });
  broadcaster.attach(io);

  io.on('connection', (socket) => {
    const on = <E extends Parameters<typeof handle>[1]>(event: E, fn: Parameters<typeof handle<E, SocketData>>[2]) =>
      handle(socket, event, fn, logger);

    /** Снимает запрос «Это я» этого сокета, если он есть. */
    function dropClaim(): void {
      const { claim } = socket.data;
      if (!claim) return;
      void socket.leave(roomNames.claim(claim.code, claim.claimId));
      delete socket.data.claim;
      rooms.cancelClaim(claim.code, claim.claimId);
    }

    /** Сокет покидает прежнюю роль (если была). Вызывается после успешного нового входа. */
    function leave(): void {
      dropClaim();
      const { code, role } = socket.data;
      for (const name of socket.rooms) {
        if (name !== socket.id) void socket.leave(name);
      }
      if (code && role) rooms.disconnect({ code, role, id: socket.data.id });
      socket.data = {};
    }

    function enter(who: Participant & { code: RoomCode }, name: string): void {
      leave();
      socket.data = who.id === undefined ? { code: who.code, role: who.role } : { code: who.code, role: who.role, id: who.id };
      void socket.join(name);
    }

    /** Ведущий работает только на компьютере, где запущен сервер (если не разрешено иное). */
    function requireLocal(): void {
      if (!allowRemoteHost && !isLocalMachine(socket.handshake.address)) {
        throw new AppError('host_not_local');
      }
    }

    function requireHost(): RoomCode {
      requireLocal();
      const { code, role } = socket.data;
      if (role !== 'host' || !code) throw new AppError('forbidden');
      return code;
    }

    function requireScreen(): RoomCode {
      const { code, role } = socket.data;
      if (role !== 'screen' || !code) throw new AppError('forbidden');
      return code;
    }

    /** Ведущий входит в комнату и получает первое view и адреса. */
    function enterHost(code: RoomCode): void {
      enter({ code, role: 'host' }, roomNames.host(code));
      replaceOtherHosts(code);
      rooms.hostEntered(code);
      socket.emit('view:host', rooms.hostView(code));
      socket.emit('host:addresses', rooms.hostAddresses(code));
    }

    /** Игрок входит в комнату и получает первое view. */
    function enterPlayer(code: RoomCode, playerId: string): void {
      enter({ code, role: 'player', id: playerId }, roomNames.player(code, playerId));
      socket.emit('view:player', rooms.playerView(code, playerId));
    }

    /** Активен последний пульт: прежние теряют роль ведущего и узнают об этом. */
    function replaceOtherHosts(code: RoomCode): void {
      const name = roomNames.host(code);
      for (const id of [...(io.sockets.adapter.rooms.get(name) ?? [])]) {
        const other = io.sockets.sockets.get(id);
        if (!other || other.id === socket.id) continue;
        void other.leave(name);
        other.data = {};
        rooms.disconnect({ code, role: 'host' });
        other.emit('host:replaced', {});
      }
    }

    on('clock:sync', () => ({ serverNow: rooms.now() }));

    on('room:create', () => {
      requireLocal();
      const { code, hostToken } = rooms.createRoom();
      enterHost(code);
      return { code, hostToken };
    });

    /** Список и захват комнат — только с этого компьютера по loopback, без исключений. */
    function requireLoopback(): void {
      if (!isLoopback(socket.handshake.address)) throw new AppError('host_not_local');
    }

    on('host:listRooms', () => {
      requireLoopback();
      return { rooms: rooms.listRooms() };
    });

    on('host:takeOver', ({ code }) => {
      requireLoopback();
      const taken = rooms.takeOver(code);
      enterHost(code);
      return taken;
    });

    on('host:resume', ({ code, hostToken }) => {
      requireLocal();
      rooms.resumeHost(code, hostToken);
      enterHost(code);
      return {};
    });

    on('screen:join', ({ code }) => {
      rooms.joinScreen(code);
      enter({ code, role: 'screen' }, roomNames.screen(code));
      socket.emit('view:screen', rooms.screenView(code));
      socket.emit('screen:joinUrl', { joinUrl: rooms.joinUrl(code) });
      return {};
    });

    on('screen:packPreview', async () => ({ preview: await rooms.screenPackPreview(requireScreen()) }));

    on('host:mediaCommand', (command) => {
      rooms.hostMediaCommand(requireHost(), command);
      return {};
    });

    on('screen:mediaStatus', (status) => {
      const code = requireScreen();
      // Управляем всеми экранами, но прогресс показываем с первого подключённого.
      const firstScreenId = io.sockets.adapter.rooms.get(roomNames.screen(code))?.values().next().value;
      if (firstScreenId === socket.id) rooms.screenMediaStatus(code, status);
      return {};
    });

    on('screen:questionShown', ({ context }) => {
      rooms.screenQuestionShown(requireScreen(), context);
      return {};
    });

    on('player:join', ({ code, name }) => {
      // Двойной тап: сокет уже игрок этой комнаты — возвращаем его же, а не создаём второго.
      const { role, code: current, id: currentId } = socket.data;
      if (role === 'player' && current === code && currentId) {
        return { playerId: currentId, token: rooms.playerToken(code, currentId) };
      }
      const joined = rooms.joinPlayer(code, name);
      enterPlayer(code, joined.playerId);
      return joined;
    });

    on('player:claimable', ({ code }) => ({ players: rooms.claimablePlayers(code) }));

    on('player:claim', ({ code, playerId }) => {
      if (socket.data.role) throw new AppError('forbidden');
      dropClaim();
      const { claimId } = rooms.claimPlayer(code, playerId);
      socket.data.claim = { code, claimId };
      void socket.join(roomNames.claim(code, claimId));
      rooms.acceptClaims(code);
      return {};
    });

    on('host:resolveClaim', ({ claimId, accept }) => {
      rooms.resolveClaim(requireHost(), claimId, accept);
      return {};
    });

    on('player:resume', ({ code, token }) => {
      const resumed = rooms.resumePlayer(code, token);
      enterPlayer(code, resumed.playerId);
      return resumed;
    });

    /** Игровые действия игрока: только сокет-игрок, id берётся из `socket.data`, а не из payload. */
    function requirePlayer(): { code: RoomCode; playerId: string } {
      const { code, role, id } = socket.data;
      if (role !== 'player' || !code || !id) throw new AppError('forbidden');
      return { code, playerId: id };
    }

    on('host:action', async (intent) => {
      await rooms.hostAction(requireHost(), intent);
      return {};
    });

    on('player:action', (intent) => {
      const { code, playerId } = requirePlayer();
      rooms.playerAction(code, playerId, intent);
      return {};
    });

    on('player:buzz', () => {
      const { code, playerId } = requirePlayer();
      rooms.buzz(code, playerId);
      return {};
    });

    on('player:say', ({ text }) => {
      const { code, playerId } = requirePlayer();
      voice.say(code, playerId, text);
      return {};
    });

    on('player:leave', () => {
      const { code, playerId } = requirePlayer();
      rooms.removePlayer(code, playerId);
      return {};
    });

    on('host:removePlayer', ({ playerId }) => {
      rooms.removePlayer(requireHost(), playerId);
      return {};
    });

    on('host:packInfo', async () => {
      return { pack: await rooms.packInfo(requireHost()) };
    });

    on('host:history', async () => {
      requireHost();
      return { games: await rooms.listHistory() };
    });
    on('host:historyGame', async ({ id }) => {
      requireHost();
      return { answers: await rooms.historyAnswers(id) };
    });
    on('host:deleteHistoryGame', async ({ id }) => {
      requireHost();
      await rooms.deleteHistoryGame(id);
      return {};
    });
    on('host:clearHistory', async () => {
      requireHost();
      await rooms.clearHistory();
      return {};
    });

    on('host:setAddress', ({ address }) => {
      rooms.setAddress(requireHost(), address);
      return {};
    });

    socket.on('disconnect', () => {
      dropClaim();
      const { code, role, id } = socket.data;
      if (code && role) rooms.disconnect({ code, role, id });
    });
  });

  return io;
}
