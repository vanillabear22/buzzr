import { ATTITUDE_LIMIT, ATTITUDE_NOTE_MAX_LENGTH } from './config.ts';
import type { ReduceResult } from './result.ts';
import type { Attitude, State } from './state.ts';

/** Разговор с ИИ-ведущим: код считает только паузу между сообщениями, остальное решает модель. */

const NEUTRAL: Attitude = { value: 0, note: '', saidAt: null };

export const attitudeTo = (state: State, playerId: string): Attitude => state.attitudes[playerId] ?? NEUTRAL;

/** Ведущий не хочет слушать этого игрока. */
export const isUnwelcome = (value: number): boolean => value <= -3;

/** Любимого слушают чаще, нелюбимого — реже. */
export function sayPauseMs(value: number): number {
  return value >= 3 ? 15_000 : isUnwelcome(value) ? 90_000 : 30_000;
}

/** Можно ли сейчас говорить с ведущим: партия или итоги, и ведёт её программа. */
export const canTalk = (state: State): boolean => state.hostMode === 'auto' && state.phase.kind !== 'lobby';

export function say(state: State, playerId: string, at: number): ReduceResult {
  if (!canTalk(state)) return { ok: false, error: { code: 'wrong_phase' } };
  if (!state.players.some((player) => player.id === playerId)) return { ok: false, error: { code: 'player_not_found' } };
  const attitude = attitudeTo(state, playerId);
  // пауза считается по нынешнему отношению, даже если оно изменилось уже после сообщения
  if (attitude.saidAt !== null && at < attitude.saidAt + sayPauseMs(attitude.value)) return { ok: false, error: { code: 'too_many_requests' } };
  return { ok: true, state: { ...state, attitudes: { ...state.attitudes, [playerId]: { ...attitude, saidAt: at } } } };
}

/** Игрока, которого уже удалили, пропускаем: модель могла думать, пока он уходил. */
export function setAttitudes(state: State, changes: readonly { playerId: string; value: number; note: string }[]): ReduceResult {
  const attitudes = { ...state.attitudes };
  for (const { playerId, value, note } of changes) {
    if (!state.players.some((player) => player.id === playerId)) continue;
    attitudes[playerId] = {
      ...attitudeTo(state, playerId),
      value: Math.max(-ATTITUDE_LIMIT, Math.min(ATTITUDE_LIMIT, Math.round(value))),
      note: note.slice(0, ATTITUDE_NOTE_MAX_LENGTH),
    };
  }
  return { ok: true, state: { ...state, attitudes } };
}
