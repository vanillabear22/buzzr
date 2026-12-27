import type { RoomCode } from '../../shared/game/index.ts';
import type { HostAddresses, MediaCommand, MediaStatus, ScreenMessage, ScreenRemark } from '../../shared/protocol/index.ts';
import type {
  HostView,
  PlayerView,
  ScreenView,
} from '../../shared/game/index.ts';
import type { Broadcaster, HostStage } from '../services/ports.ts';
import type { Role } from '../services/RoomService.ts';
import type { TypedServer } from './handle.ts';

/** Данные сокета: заполняются после успешного join/resume. */
export interface SocketData {
  code?: RoomCode;
  role?: Role;
  /** Есть у игрока. */
  id?: string;
  /** Телефон ждёт решения ведущего по «Это я». */
  claim?: { code: RoomCode; claimId: string };
}

export const rooms = {
  host: (code: RoomCode) => `room:${code}:host`,
  screen: (code: RoomCode) => `room:${code}:screen`,
  player: (code: RoomCode, playerId: string) => `room:${code}:player:${playerId}`,
  claim: (code: RoomCode, claimId: string) => `room:${code}:claim:${claimId}`,
};

/**
 * Рассылка поверх комнат Socket.IO. Создаётся до сервера (его нужно отдать в RoomService),
 * `registerSocket` подключает к нему `io` через `attach`.
 */
export class SocketBroadcaster implements Broadcaster, HostStage {
  private io: TypedServer<SocketData> | null = null;

  attach(io: TypedServer<SocketData>): void {
    this.io = io;
  }

  sendToHost(code: RoomCode, view: HostView): void {
    this.io?.to(rooms.host(code)).emit('view:host', view);
  }

  sendToScreens(code: RoomCode, view: ScreenView): void {
    this.io?.to(rooms.screen(code)).emit('view:screen', view);
  }

  sendToPlayer(code: RoomCode, playerId: string, view: PlayerView): void {
    this.io?.to(rooms.player(code, playerId)).emit('view:player', view);
  }

  sendAddressesToHost(code: RoomCode, addresses: HostAddresses): void {
    this.io?.to(rooms.host(code)).emit('host:addresses', addresses);
  }

  sendJoinUrlToScreens(code: RoomCode, joinUrl: string): void {
    this.io?.to(rooms.screen(code)).emit('screen:joinUrl', { joinUrl });
  }

  sendMediaCommandToScreens(code: RoomCode, command: MediaCommand): void {
    this.io?.to(rooms.screen(code)).emit('screen:mediaCommand', command);
  }

  sendMessageToScreens(code: RoomCode, message: ScreenMessage): void {
    this.io?.to(rooms.screen(code)).emit('screen:message', message);
  }

  sendRemarkToScreens(code: RoomCode, remark: ScreenRemark): void {
    this.io?.to(rooms.screen(code)).emit('screen:remark', remark);
  }

  sendMediaStatusToHost(code: RoomCode, status: MediaStatus): void {
    this.io?.to(rooms.host(code)).emit('host:mediaStatus', status);
  }

  sendClaimResult(code: RoomCode, claimId: string, result: { playerId: string; token: string } | null): void {
    const io = this.io;
    if (!io) return;
    const room = rooms.claim(code, claimId);
    for (const socketId of io.sockets.adapter.rooms.get(room) ?? []) {
      const socket = io.sockets.sockets.get(socketId);
      if (!socket) continue;
      if (result) socket.emit('player:claimed', result);
      else socket.emit('player:claimRejected', {});
      void socket.leave(room);
      delete socket.data.claim;
    }
  }

  notifyPlayerRemoved(code: RoomCode, playerId: string): void {
    const io = this.io;
    if (!io) return;
    const room = rooms.player(code, playerId);
    for (const socketId of io.sockets.adapter.rooms.get(room) ?? []) {
      const socket = io.sockets.sockets.get(socketId);
      if (!socket) continue;
      socket.emit('player:removed', {});
      void socket.leave(room);
      delete socket.data.code;
      delete socket.data.role;
      delete socket.data.id;
    }
  }
}
