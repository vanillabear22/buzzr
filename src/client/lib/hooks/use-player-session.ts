import { m } from '../../i18n/index.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { describeError, isCallError } from '../ack.ts';
import { joinAsPlayer, startPlayer } from '../session.ts';
import { call } from '../socket.ts';
import { useGameStore } from '../store.ts';
import { tokens } from '../token-store.ts';
import { useAsyncAction } from './use-async-action.ts';
import { useCallEffect } from './use-call-effect.ts';

export type PlayerSessionState =
  /** Ждём соединения или ответа на resume. */
  | { status: 'connecting' }
  /** Нужно имя. `notice` — почему игрок снова видит форму. */
  | { status: 'form'; notice: string | null; roomFull: boolean }
  | { status: 'player' }
  | { status: 'spectator' }
  /** Комнаты с этим кодом нет: неверный код или сервер перезапускался. */
  | { status: 'closed' }
  | { status: 'error'; message: string };

/** Результат `usePlayerSession` (не путать с `PlayerSession` из `lib/tokens.ts` — токенами сессии). */
export interface PlayerSessionControls {
  state: PlayerSessionState;
  submitting: boolean;
  join: (name: string) => Promise<void>;
  joinAsSpectator: (name: string) => Promise<void>;
}

/**
 * Телефон: есть токен — resume, иначе форма имени. После переподключения роль восстанавливается:
 * игрок — по токену, зритель — повторным входом (токена у зрителя нет).
 */
export function usePlayerSession(code: string): PlayerSessionControls {
  const connected = useGameStore((s) => s.connected);
  const removed = useGameStore((s) => s.removed);
  const [state, setState] = useState<PlayerSessionState>({ status: 'connecting' });
  // один вход за раз: двойной тап не отправляет форму дважды
  const { run, busy: submitting } = useAsyncAction();
  const spectatorName = useRef<string | null>(null);

  useCallEffect(
    () => {
      if (!connected) return null;
      const name = spectatorName.current;
      if (name) return call('spectator:join', { code, name }).then((): PlayerSessionState => ({ status: 'spectator' }));
      return startPlayer(call, tokens, code).then(
        (result): PlayerSessionState =>
          result.kind === 'joined'
            ? { status: 'player' }
            : result.kind === 'room_closed'
              ? { status: 'closed' }
              : {
                  status: 'form',
                  roomFull: false,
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
          setState({ status: 'form', roomFull: true, notice: m.play_notice_room_full() });
        } else {
          setState({ status: 'form', roomFull: false, notice: describeError(result.error) });
        }
      }
    },
    [code, run],
  );

  const joinAsSpectator = useCallback(
    async (name: string) => {
      const result = await run(() => call('spectator:join', { code, name }));
      if (result.ok) {
        spectatorName.current = name;
        setState({ status: 'spectator' });
      } else if (!result.ignored) {
        setState(
          isCallError(result.error, 'room_not_found')
            ? { status: 'closed' }
            : { status: 'form', roomFull: false, notice: describeError(result.error) },
        );
      }
    },
    [code, run],
  );

  const effective: PlayerSessionState = removed
    ? { status: 'form', roomFull: false, notice: m.play_notice_removed() }
    : state;

  return { state: effective, submitting, join, joinAsSpectator };
}
