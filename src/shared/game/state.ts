import { z } from 'zod';
import { MAX_PLAYERS, PLAYER_COLOR_COUNT, PLAYER_NAME_MAX_LENGTH, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from './config.ts';

/** Идентификатор игрока, зрителя или пакета в состоянии; генерирует сервер. */
export const ParticipantId = z.string().min(1).max(64);

/** Код комнаты: ROOM_CODE_LENGTH заглавных латинских букв. */
export const RoomCode = z.string().regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`));
export type RoomCode = z.infer<typeof RoomCode>;

/** Имя игрока/зрителя: пробелы по краям обрезаются, 1–24 символа. */
export const PlayerName = z.string().trim().min(1).max(PLAYER_NAME_MAX_LENGTH);

export const PlayerColor = z.int().min(0).max(PLAYER_COLOR_COUNT - 1);

export const Player = z.object({
  id: ParticipantId,
  name: PlayerName,
  color: PlayerColor,
  score: z.number(),
  connected: z.boolean(),
});
export type Player = z.infer<typeof Player>;

export const Spectator = z.object({
  id: ParticipantId,
  name: PlayerName,
  connected: z.boolean(),
});
export type Spectator = z.infer<typeof Spectator>;

/** Выбранный пакет. Полный Pack появится в состоянии на этапе 3. */
export const PackRef = z.object({
  id: z.string().min(1).max(64),
  name: z.string(),
});
export type PackRef = z.infer<typeof PackRef>;

/** Фаза игры. На этапе 3 сюда добавляются игровые фазы (новые варианты union по `kind`). */
export const Phase = z.discriminatedUnion('kind', [z.object({ kind: z.literal('lobby') })]);
export type Phase = z.infer<typeof Phase>;

/**
 * Состояние комнаты. Сохраняется в файл и читается обратно (валидация схемой).
 * Токены (hostToken, токены игроков) здесь НЕ хранятся — это забота RoomService.
 */
export const State = z.object({
  code: RoomCode,
  players: z.array(Player).max(MAX_PLAYERS),
  spectators: z.array(Spectator),
  pack: PackRef.nullable(),
  phase: Phase,
});
export type State = z.infer<typeof State>;

export function createLobby(code: RoomCode): State {
  return { code, players: [], spectators: [], pack: null, phase: { kind: 'lobby' } };
}
