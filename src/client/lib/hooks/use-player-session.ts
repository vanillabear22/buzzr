import { m } from '../../i18n/index.ts';
import { useCallback, useEffect, useState } from 'react';
import { describeError, isCallError } from '../ack.ts';
import { joinAsPlayer, startPlayer } from '../session.ts';
import { call } from '../socket.ts';
import { useGameStore } from '../store.ts';
import { tokens } from '../token-store.ts';
import { useAsyncAction } from './use-async-action.ts';
import { useCallEffect } from './use-call-effect.ts';

type PlayerSessionState =
  /** Ждём соединения или ответа на resume. */
  | { status: 'connecting' }
  /** Нужно имя. `notice` — почему игрок снова видит форму. */
  | { status: 'form'; notice: string | null }
  | { status: 'player' }
  /** Комнаты с этим кодом нет: неверный код или сервер перезапускался. */
  | { status: 'closed' }
  /** Все места игроков заняты (`room_full`). */
  | { status: 'full' }
  | { status: 'error'; message: string };

/** Результат `usePlayerSession` (не путать с `PlayerSession` из `lib/tokens.ts` — токенами сессии). */
export interface PlayerSessionControls {
  state: PlayerSessionState;
  submitting: boolean;
  join: (name: string) => Promise<void>;
}

/** Телефон: есть токен — resume, иначе форма имени. После переподключения игрок возвращается по токену. */
export function usePlayerSession(code: string): PlayerSessionControls {
  const connected = useGameStore((s) => s.connected);
  const removed = useGameStore((s) => s.removed);
  const [state, setState] = useState<PlayerSessionState>({ status: 'connecting' });
  // один вход за раз: двойной тап не отправляет форму дважды
  const { run, busy: submitting } = useAsyncAction();

  useCallEffect(
    () => {
      if (!connected) return null;
      return startPlayer(call, tokens, code).then(
        (result): PlayerSessionState =>
          result.kind === 'joined'
            ? { status: 'player' }
            : result.kind === 'room_closed'
              ? { status: 'closed' }
              : {
                  status: 'form',
                  notice: result.reason === 'token_rejected' ? m.play_notice_token_rejected() : null,
                },
      );
    },
    {
      onResult: setState,
      onError: (error) =>
        setState(isCallError(error, 'room_not_found') ? { status: 'closed' } : { status: 'error', message: describeError(error) }),
    },
    [connected, code],
  );

  // Ведущий удалил игрока: токен больше не действует, форма показывается поверх прежнего состояния.
  useEffect(() => {
    if (removed) tokens.clearPlayer(code);
  }, [removed, code]);

  const join = useCallback(
    async (name: string) => {
      const result = await run(() => joinAsPlayer(call, tokens, code, name));
      if (result.ok) {
        useGameStore.getState().clearRemoved();
        setState({ status: 'player' });
      } else if (!result.ignored) {
        if (isCallError(result.error, 'room_not_found')) {
          setState({ status: 'closed' });
        } else if (isCallError(result.error, 'room_full')) {
          setState({ status: 'full' });
        } else {
          setState({ status: 'form', notice: describeError(result.error) });
        }
      }
    },
    [code, run],
  );

  const effective: PlayerSessionState = removed
    ? { status: 'form', notice: m.play_notice_removed() }
    : state;

  return { state: effective, submitting, join };
}
