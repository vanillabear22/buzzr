import { z } from 'zod';
import { PackRef, Player, RoomCode, Spectator, type State } from './state.ts';

/**
 * Представления состояния по ролям. Строятся только из полей State; токенов в State нет,
 * поэтому попасть в представление они не могут. Типы — единственный источник для протокола.
 * На этапе 3 в PhaseView добавляются игровые фазы, и фильтрация скрытых данных (ответы, ставки)
 * делается здесь же, на сервере.
 */

/** Публичные данные игрока (то, что видят все). */
export const PlayerPublic = Player;
export type PlayerPublic = z.infer<typeof PlayerPublic>;

/** Фаза в представлении. Сейчас совпадает с фазой состояния. */
export const PhaseView = z.discriminatedUnion('kind', [z.object({ kind: z.literal('lobby') })]);
export type PhaseView = z.infer<typeof PhaseView>;

export const HostView = z.object({
  code: RoomCode,
  players: z.array(PlayerPublic),
  spectators: z.array(Spectator),
  pack: PackRef.nullable(),
  phase: PhaseView,
});
export type HostView = z.infer<typeof HostView>;

export const ScreenView = z.object({
  code: RoomCode,
  players: z.array(PlayerPublic),
  spectatorCount: z.number().int().nonnegative(),
  pack: PackRef.nullable(),
  phase: PhaseView,
});
export type ScreenView = z.infer<typeof ScreenView>;

/** Зритель видит то же, что общий экран, но без медиа (медиа в представлениях этапа 3 не отдаются). */
export const SpectatorView = ScreenView;
export type SpectatorView = ScreenView;

export const PlayerView = z.object({
  code: RoomCode,
  me: PlayerPublic,
  players: z.array(PlayerPublic),
  pack: PackRef.nullable(),
  phase: PhaseView,
});
export type PlayerView = z.infer<typeof PlayerView>;


/** Поля копируются явно (не spread): лишнее, что попало бы в State, в представление не уйдёт. */
function publicPlayer(player: Player): PlayerPublic {
  return { id: player.id, name: player.name, color: player.color, score: player.score, connected: player.connected };
}

function publicSpectator(spectator: Spectator): Spectator {
  return { id: spectator.id, name: spectator.name, connected: spectator.connected };
}

function packRef(pack: PackRef | null): PackRef | null {
  return pack && { id: pack.id, name: pack.name };
}

function phaseView(state: State): PhaseView {
  return { kind: state.phase.kind };
}

export function toHostView(state: State): HostView {
  return {
    code: state.code,
    players: state.players.map(publicPlayer),
    spectators: state.spectators.map(publicSpectator),
    pack: packRef(state.pack),
    phase: phaseView(state),
  };
}

export function toScreenView(state: State): ScreenView {
  return {
    code: state.code,
    players: state.players.map(publicPlayer),
    spectatorCount: state.spectators.length,
    pack: packRef(state.pack),
    phase: phaseView(state),
  };
}

export function toSpectatorView(state: State): SpectatorView {
  return toScreenView(state);
}

/** `null`, если игрока с таким id нет. */
export function toPlayerView(state: State, playerId: string): PlayerView | null {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) return null;
  return {
    code: state.code,
    me: publicPlayer(me),
    players: state.players.map(publicPlayer),
    pack: packRef(state.pack),
    phase: phaseView(state),
  };
}
