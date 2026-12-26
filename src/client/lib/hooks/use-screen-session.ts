import { useState } from 'react';
import { describeError, isCallError } from '../ack.ts';
import { call } from '../socket.ts';
import { useGameStore } from '../store.ts';
import { useCallEffect } from './use-call-effect.ts';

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

  useCallEffect(
    () => (connected ? call('screen:join', { code }) : null),
    {
      onResult: () => setState({ status: 'ready' }),
      onError: (error) =>
        setState(
          isCallError(error, 'room_not_found')
            ? { status: 'closed' }
            : { status: 'error', message: describeError(error) },
        ),
    },
    [connected, code],
  );

  return state;
}
