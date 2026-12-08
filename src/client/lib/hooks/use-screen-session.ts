import { useEffect, useState } from 'react';
import { CallError, describeError } from '../ack.ts';
import { call } from '../socket.ts';
import { useGameStore } from '../store.ts';

export type ScreenSessionState =
  | { status: 'connecting' }
  | { status: 'ready' }
  /** Комнаты с этим кодом нет: неверный код или сервер перезапускался. */
  | { status: 'closed' }
  | { status: 'error'; message: string };

/** Общий экран: `screen:join` после каждого (пере)подключения сокета. */
export function useScreenSession(code: string): ScreenSessionState {
  const connected = useGameStore((s) => s.connected);
  const [state, setState] = useState<ScreenSessionState>({ status: 'connecting' });

  useEffect(() => {
    if (!connected) return;
    let active = true;
    call('screen:join', { code }).then(
      () => active && setState({ status: 'ready' }),
      (error: unknown) =>
        active &&
        setState(
          error instanceof CallError && error.code === 'room_not_found'
            ? { status: 'closed' }
            : { status: 'error', message: describeError(error) },
        ),
    );
    return () => {
      active = false;
    };
  }, [connected, code]);

  return state;
}
