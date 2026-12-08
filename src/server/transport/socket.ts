import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';

export function registerSocket(httpServer: HttpServer): Server {
  const io = new Server(httpServer);

  io.on('connection', (socket) => {
    socket.on('disconnect', () => {
      // заглушка: обработчики событий появятся вместе с RoomService
    });
  });

  return io;
}
