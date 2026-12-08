import { z } from 'zod';
import { PackRef, ParticipantId, PlayerName } from './state.ts';

/**
 * Действия над состоянием. `at` — время получения сервером (мс), reducer сам времени не измеряет.
 * Идентификаторы генерирует сервер (RoomService), не клиент.
 */
const at = z.number();

export const Action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('playerJoin'), at, playerId: ParticipantId, name: PlayerName }),
  z.object({ type: z.literal('spectatorJoin'), at, spectatorId: ParticipantId, name: PlayerName }),
  /** `id` — игрок или зритель. */
  z.object({ type: z.literal('setConnected'), at, id: ParticipantId, connected: z.boolean() }),
  z.object({ type: z.literal('removeSpectator'), at, spectatorId: ParticipantId }),
  z.object({ type: z.literal('removePlayer'), at, playerId: ParticipantId }),
  z.object({ type: z.literal('renamePlayer'), at, playerId: ParticipantId, name: PlayerName }),
  z.object({ type: z.literal('selectPack'), at, pack: PackRef }),
]);
export type Action = z.infer<typeof Action>;
