import { useEffect, useState } from 'react';
import type { MediaCommand, MediaStatus } from '../../../shared/protocol/index.ts';
import { describeError } from '@/lib/ack';
import { call, socket } from '@/lib/socket';
import { useGameStore } from '@/lib/store';

const STATUS_TIMEOUT_MS = 5_000;

/** У клипов без свежего статуса отключаем управление с пульта. */
export function useScreenMedia(context: string | null) {
  const online = useGameStore((state) => state.connected && state.hostReady);
  const [statuses, setStatuses] = useState<ReadonlyMap<number, MediaStatus>>(() => new Map());
  // Контекст, в котором клип уже играл: при смене вопроса флаг сбрасывается сам.
  const [played, setPlayed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (context === null) return;
    const expires = new Map<number, number>();

    function clearTimers() {
      for (const timer of expires.values()) window.clearTimeout(timer);
      expires.clear();
    }

    function onStatus(status: MediaStatus) {
      if (status.context !== context) return;
      const { index } = status;
      setStatuses(previous => new Map(previous).set(index, status));
      if (status.state === 'playing') setPlayed(status.context);
      window.clearTimeout(expires.get(index));
      expires.set(index, window.setTimeout(() => {
        expires.delete(index);
        setStatuses(previous => {
          const next = new Map(previous);
          next.delete(index);
          return next;
        });
        if (expires.size === 0) setPlayed(null);
      }, STATUS_TIMEOUT_MS));
    }

    function onDisconnect() {
      clearTimers();
      setStatuses(new Map());
      setPlayed(null);
      setError(null);
    }

    socket.on('host:mediaStatus', onStatus);
    socket.on('disconnect', onDisconnect);
    return () => {
      clearTimers();
      socket.off('host:mediaStatus', onStatus);
      socket.off('disconnect', onDisconnect);
    };
  }, [context]);

  async function send(command: MediaCommand): Promise<void> {
    if (!online || !socket.connected) return;
    setError(null);
    try {
      await call('host:mediaCommand', command);
    } catch (error) {
      setError(describeError(error));
    }
  }

  // Статусы прошлого вопроса живут до таймаута: отдаём только текущие.
  const statusOf = (index: number) => {
    const status = statuses.get(index);
    return status?.context === context ? status : undefined;
  };
  return { context, online, statusOf, played: played !== null && played === context, error, send };
}
