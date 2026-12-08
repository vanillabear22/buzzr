import { useCallback, useEffect, useRef, useState } from 'react';
import { CallError, describeError } from '../ack.ts';
import { joinAsPlayer, startPlayer } from '../session.ts';
import { call } from '../socket.ts';
import { useGameStore } from '../store.ts';
import { tokens } from '../token-store.ts';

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

export interface PlayerSession {
  state: PlayerSessionState;
  submitting: boolean;
  join: (name: string) => Promise<void>;
  joinAsSpectator: (name: string) => Promise<void>;
}

/**
 * Телефон: есть токен — resume, иначе форма имени. После переподключения роль восстанавливается:
 * игрок — по токену, зритель — повторным входом (токена у зрителя нет).
 */
export function usePlayerSession(code: string): PlayerSession {
  const connected = useGameStore((s) => s.connected);
  const removed = useGameStore((s) => s.removed);
  const [state, setState] = useState<PlayerSessionState>({ status: 'connecting' });
  const [submitting, setSubmitting] = useState(false);
  const spectatorName = useRef<string | null>(null);
  /** Синхронная защита от двойного тапа: state обновляется только после рендера. */
  const inFlight = useRef(false);

  useEffect(() => {
    if (!connected) return;
    let active = true;
    const name = spectatorName.current;
    const start = name
      ? call('spectator:join', { code, name }).then(() => ({ status: 'spectator' }) as PlayerSessionState)
      : startPlayer(call, tokens, code).then(
          (result): PlayerSessionState =>
            result.kind === 'joined'
              ? { status: 'player' }
              : result.kind === 'room_closed'
                ? { status: 'closed' }
                : {
                  status: 'form',
                  roomFull: false,
                  notice: result.reason === 'token_rejected' ? 'Вас нет в этой комнате. Введите имя, чтобы войти снова.' : null,
                },
        );
    start.then(
      (next) => active && setState(next),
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

  // Ведущий удалил игрока: токен больше не действует, форма показывается поверх прежнего состояния.
  useEffect(() => {
    if (removed) tokens.clearPlayer(code);
  }, [removed, code]);

  const join = useCallback(
    async (name: string) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setSubmitting(true);
      try {
        await joinAsPlayer(call, tokens, code, name);
        useGameStore.getState().clearRemoved();
        setState({ status: 'player' });
      } catch (error) {
        if (error instanceof CallError && error.code === 'room_not_found') {
          setState({ status: 'closed' });
        } else if (error instanceof CallError && error.code === 'room_full') {
          setState({ status: 'form', roomFull: true, notice: 'В комнате все места заняты. Можно войти зрителем.' });
        } else {
          setState({ status: 'form', roomFull: false, notice: describeError(error) });
        }
      } finally {
        inFlight.current = false;
        setSubmitting(false);
      }
    },
    [code],
  );

  const joinAsSpectator = useCallback(
    async (name: string) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setSubmitting(true);
      try {
        await call('spectator:join', { code, name });
        spectatorName.current = name;
        setState({ status: 'spectator' });
      } catch (error) {
        setState(
          error instanceof CallError && error.code === 'room_not_found'
            ? { status: 'closed' }
            : { status: 'form', roomFull: false, notice: describeError(error) },
        );
      } finally {
        inFlight.current = false;
        setSubmitting(false);
      }
    },
    [code],
  );

  const effective: PlayerSessionState = removed
    ? { status: 'form', roomFull: false, notice: 'Ведущий удалил вас из комнаты. Введите имя, чтобы войти снова.' }
    : state;

  return { state: effective, submitting, join, joinAsSpectator };
}
