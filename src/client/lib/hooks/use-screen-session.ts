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
  /** Нет ключа экрана или он чужой: экран открывается по ссылке с пульта. */
  | { status: 'forbidden' }
  | { status: 'error'; message: string };

/** Общий экран: `screen:join` после каждого (пере)подключения сокета. */
export function useScreenSession(code: string, key: string): ScreenSessionState {
  const connected = useGameStore((s) => s.connected);
  const [state, setState] = useState<ScreenSessionState>({ status: 'connecting' });

  useCallEffect(
    () => (connected ? call('screen:join', { code, key }) : null),
    {
      onResult: () => setState({ status: 'ready' }),
      onError: (error) =>
        setState(
          isCallError(error, 'room_not_found')
            ? { status: 'closed' }
            : isCallError(error, 'screen_key_invalid')
              ? { status: 'forbidden' }
              : { status: 'error', message: describeError(error) },
        ),
    },
    [connected, code, key],
  );

  return state;
}
