import { z } from 'zod';
import { Pack } from '../pack/index.ts';
import { PackRef, ParticipantId, PlayerName } from './state.ts';

/**
 * Действия над состоянием. `at` — время получения сервером (мс), reducer сам времени не измеряет.
 * Идентификаторы генерирует сервер (RoomService), не клиент.
 */
const at = z.number();
/** Случайное число [0, 1), приходит от сервера. */
const random = z.number().gte(0).lt(1);
const index = z.int().nonnegative();

export const Action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('playerJoin'), at, playerId: ParticipantId, name: PlayerName }),
  z.object({ type: z.literal('spectatorJoin'), at, spectatorId: ParticipantId, name: PlayerName }),
  /** `id` — игрок или зритель. */
  z.object({ type: z.literal('setConnected'), at, id: ParticipantId, connected: z.boolean() }),
  z.object({ type: z.literal('removeSpectator'), at, spectatorId: ParticipantId }),
  z.object({ type: z.literal('removePlayer'), at, playerId: ParticipantId }),
  z.object({ type: z.literal('renamePlayer'), at, playerId: ParticipantId, name: PlayerName }),
  z.object({ type: z.literal('selectPack'), at, pack: PackRef }),
  /** Только лобби: `pack` — полный пакет, выбранный через `selectPack`. */
  z.object({ type: z.literal('startGame'), at, pack: Pack, random }),
  /** Ведущий: заставка → табло; показ ответа → следующий вопрос/раунд. */
  z.object({ type: z.literal('next'), at }),
  /** Без `playerId` — ведущий выбирает за игрока с ходом. */
  z.object({ type: z.literal('pick'), at, themeIndex: index, questionIndex: index, playerId: ParticipantId.optional() }),
  z.object({ type: z.literal('openButtons'), at }),
  z.object({ type: z.literal('buzz'), at, playerId: ParticipantId }),
  /** Шлёт сервер по таймеру (`nextDeadline`). */
  z.object({ type: z.literal('timeout'), at, random }),
  z.object({ type: z.literal('judge'), at, correct: z.boolean() }),
  z.object({ type: z.literal('reveal'), at }),
  /** Абсолютное значение счёта. */
  z.object({ type: z.literal('adjustScore'), at, playerId: ParticipantId, score: z.number() }),
  z.object({ type: z.literal('skipRound'), at }),
  z.object({ type: z.literal('undo'), at }),
]);
export type Action = z.infer<typeof Action>;
