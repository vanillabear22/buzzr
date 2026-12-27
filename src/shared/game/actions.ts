import { z } from 'zod';
import { Pack } from '../pack/index.ts';
import { GameSettings, HostMode, JudgeReason, MediaNames, PackRef, ParticipantId, PlayerName, Stars } from './state.ts';

/**
 * Действия над состоянием. `at` — время получения сервером (мс), reducer сам времени не измеряет.
 * Идентификаторы генерирует сервер (RoomService), не клиент.
 */
const at = z.number();
/** Случайное число [0, 1), приходит от сервера. */
const random = z.number().gte(0).lt(1);
const index = z.int().nonnegative();
/** Кто действует; без `by` — ведущий за игрока, чей ход. */
const by = ParticipantId.optional();

/** Ставка аукциона. */
const Bid = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('pass') }),
  z.object({ kind: z.literal('raise'), amount: z.int().nonnegative() }),
  z.object({ kind: z.literal('allIn') }),
]);
type Bid = z.infer<typeof Bid>;

export const Action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('playerJoin'), at, playerId: ParticipantId, name: PlayerName }),
  z.object({ type: z.literal('setConnected'), at, id: ParticipantId, connected: z.boolean() }),
  /** Шлёт сервер: закрылся последний пульт (`at` — момент закрытия) или пульт вернулся. */
  z.object({ type: z.literal('setHostConnected'), at, connected: z.boolean() }),
  /** Шлёт сервер: открылся первый общий экран или закрылся последний. */
  z.object({ type: z.literal('setScreenConnected'), at, connected: z.boolean() }),
  /** Экран показал вопрос полностью: текст прочитан, звук и видео доиграли. */
  z.object({ type: z.literal('questionShown'), at }),
  z.object({ type: z.literal('removePlayer'), at, playerId: ParticipantId }),
  z.object({ type: z.literal('selectPack'), at, pack: PackRef }),
  /** Только лобби: `pack` — полный пакет, выбранный через `selectPack`. */
  /** `gameId` — id партии в истории, выдаёт сервер. */
  z.object({ type: z.literal('startGame'), at, pack: Pack, media: MediaNames.optional(), random, gameId: z.string().max(64).optional() }),
  /** Ведущий: заставка → табло; показ ответа → следующий вопрос/раунд. */
  /** `random` — выбор выбирающего среди игроков с наименьшим счётом, если переход начинает новый раунд. */
  z.object({ type: z.literal('next'), at, random: random.optional() }),
  /** `by` — игрок с ходом, только при автоведущем. */
  z.object({ type: z.literal('pick'), at, by, themeIndex: index, questionIndex: index }),
  z.object({ type: z.literal('openButtons'), at }),
  /** Вопрос из нескольких изображений: следующее или все сразу. */
  z.object({ type: z.literal('showFrames'), at, all: z.boolean() }),
  z.object({ type: z.literal('buzz'), at, playerId: ParticipantId }),
  /** Шлёт сервер по таймеру (`nextDeadline`). */
  z.object({ type: z.literal('timeout'), at, random }),
  z.object({ type: z.literal('judge'), at, correct: z.boolean(), reason: JudgeReason.optional() }),
  /** Шлёт сервер: модель не смогла оценить письменный ответ, решает человек. */
  z.object({ type: z.literal('judgeFailed'), at, playerId: ParticipantId }),
  /** Отвечающий выбрал вариант на телефоне: вердикт выносит система. */
  z.object({ type: z.literal('chooseOption'), at, by: ParticipantId, label: z.string() }),
  /** Отвечающий написал ответ: только при автоведущем и в вопросе без вариантов. */
  z.object({ type: z.literal('submitAnswer'), at, by: ParticipantId, text: z.string() }),
  z.object({ type: z.literal('reveal'), at }),
  /** Абсолютное значение счёта. */
  z.object({ type: z.literal('adjustScore'), at, playerId: ParticipantId, score: z.number() }),
  z.object({ type: z.literal('skipRound'), at, random: random.optional() }),
  /** Ведущий назначает, у кого ход выбирать вопрос. */
  z.object({ type: z.literal('setChooser'), at, playerId: ParticipantId }),
  z.object({ type: z.literal('finishGame'), at }),
  z.object({ type: z.literal('undo'), at }),
  /** Передать вопрос (`secret*`). */
  z.object({ type: z.literal('giveSecret'), at, by, targetId: ParticipantId }),
  z.object({ type: z.literal('choosePrice'), at, by, price: z.int().nonnegative() }),
  z.object({ type: z.literal('stake'), at, by, bid: Bid }),
  /** Вычеркнуть тему финала. */
  z.object({ type: z.literal('removeTheme'), at, by, themeIndex: index }),
  /** Финал или групповой вопрос раунда; ставка в раунде — только `stakeAll`. */
  z.object({ type: z.literal('groupStake'), at, playerId: ParticipantId, amount: z.int() }),
  z.object({ type: z.literal('groupAnswer'), at, playerId: ParticipantId, text: z.string() }),
  z.object({ type: z.literal('groupJudge'), at, playerId: ParticipantId, correct: z.boolean(), reason: JudgeReason.optional() }),
  /** Игрок написал ИИ-ведущему: проверяется только пауза, сам текст в состояние не попадает. */
  z.object({ type: z.literal('say'), at, playerId: ParticipantId }),
  /** Шлёт сервер: модель изменила отношение к игрокам. */
  z.object({ type: z.literal('setAttitudes'), at, changes: z.array(z.object({ playerId: ParticipantId, value: z.number(), note: z.string() })) }),
  /** Кто ведёт игру; в любой фазе, отменой не откатывается. */
  z.object({ type: z.literal('setHostMode'), at, mode: HostMode }),
  /** Заменяет настройки текущего режима. */
  z.object({ type: z.literal('updateSettings'), at, settings: GameSettings }),
  /** Только из `finished`: назад в лобби, счёт 0, пакет и игроки сохраняются. */
  z.object({ type: z.literal('resetToLobby'), at }),
  /** Оценка пакета в итогах законченной партии; без `by` — ведущий. */
  z.object({ type: z.literal('rate'), at, by, stars: Stars }),
]);
export type Action = z.infer<typeof Action>;
