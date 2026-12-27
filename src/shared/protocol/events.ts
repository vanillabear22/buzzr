import { z } from 'zod';
import { AnswerRecord, FINAL_ANSWER_MAX_LENGTH, GameId, GameSettings, GameSummary, HostMode, HostView, PlayerPublic, PlayerView, RandomSpecials, RoomCode, SAY_MAX_LENGTH, ScreenView, PlayerName, Stars } from '../game/index.ts';
import { AckError } from './errors.ts';
import type { Ack } from './errors.ts';
import { PackId, PackInfo } from './http.ts';
import { MediaCommand, MediaContext, MediaStatus } from './media.ts';

/** Код комнаты из ввода пользователя: регистр и пробелы нормализуются. */
export const RoomCodeInput = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(RoomCode);

const Id = z.string().min(1).max(64);
const Token = z.string().min(1).max(128);
const Empty = z.object({});
const ScreenPackPreview = PackInfo.pick({ authors: true, tags: true, difficulty: true, logoUrl: true }).extend({
  id: PackId,
  description: z.string().optional(),
  rounds: z.int().nonnegative(),
  themes: z.int().nonnegative(),
  questions: z.int().nonnegative(),
});
export type ScreenPackPreview = z.infer<typeof ScreenPackPreview>;
const Index = z.int().nonnegative().max(999);
/** Строка списка активных комнат на пульте. */
export const RoomSummary = z.object({
  code: RoomCode,
  packName: z.string().nullable(),
  phase: z.string(),
  players: z.int().nonnegative(),
  connectedPlayers: z.int().nonnegative(),
  hostConnected: z.boolean(),
  /** Последнее изменение или подключение, мс. */
  lastActiveAt: z.number(),
});
export type RoomSummary = z.infer<typeof RoomSummary>;
/** Счёт, который ведущий может выставить вручную. */
const ScoreValue = z.int().min(-10_000_000).max(10_000_000);
/** Цена, ставка или сумма: неотрицательное целое. */
const Amount = z.int().nonnegative();
/** Ставка аукциона (та же форма, что `Bid` в game, но с ограничением суммы). */
const BidInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('pass') }),
  z.object({ kind: z.literal('raise'), amount: Amount }),
  z.object({ kind: z.literal('allIn') }),
]);

/** Намерения ведущего. Reducer-действия собирает сервер (время, случайность, пакет). */
export const HostIntent = z.discriminatedUnion('type', [
  /** Начать игру с выбранным пакетом; без `randomSpecials` типы вопросов — из пакета. */
  z.object({ type: z.literal('start'), randomSpecials: RandomSpecials.optional() }),
  z.object({ type: z.literal('pick'), themeIndex: Index, questionIndex: Index }),
  z.object({ type: z.literal('openButtons') }),
  /** Вопрос из нескольких изображений: следующее или все сразу. */
  z.object({ type: z.literal('showFrames'), all: z.boolean() }),
  z.object({ type: z.literal('judge'), correct: z.boolean() }),
  z.object({ type: z.literal('reveal') }),
  z.object({ type: z.literal('next') }),
  z.object({ type: z.literal('adjustScore'), playerId: Id, score: ScoreValue }),
  z.object({ type: z.literal('undo') }),
  z.object({ type: z.literal('skipRound') }),
  z.object({ type: z.literal('finishGame') }),
  /** Назначить, у кого ход выбирать вопрос. */
  z.object({ type: z.literal('setChooser'), playerId: Id }),
  /** Ниже — ведущий действует за игрока, чей ход. */
  z.object({ type: z.literal('giveSecret'), targetId: Id }),
  z.object({ type: z.literal('choosePrice'), price: Amount }),
  z.object({ type: z.literal('stake'), bid: BidInput }),
  z.object({ type: z.literal('removeTheme'), themeIndex: Index }),
  z.object({ type: z.literal('groupJudge'), playerId: Id, correct: z.boolean() }),
  /** Забрать управление у автоведущего или вернуть его; в любой фазе. */
  z.object({ type: z.literal('setHostMode'), mode: HostMode }),
  /** Настройки текущего режима; меняются в любой фазе, идущие отсчёты пересчитываются. */
  z.object({ type: z.literal('updateSettings'), settings: GameSettings }),
  /** «Сыграть ещё»: из итогов в лобби. */
  z.object({ type: z.literal('playAgain') }),
  /** Оценка пакета в итогах законченной партии. */
  z.object({ type: z.literal('rate'), stars: Stars }),
]);
export type HostIntent = z.infer<typeof HostIntent>;

/** Намерения игрока в вопросе, финале и итогах; `playerId` берётся из сокета, не из payload. */
export const PlayerIntent = z.discriminatedUnion('type', [
  /** Выбрать вопрос и написать ответ после нажатия — только при автоведущем. */
  z.object({ type: z.literal('pick'), themeIndex: Index, questionIndex: Index }),
  z.object({ type: z.literal('submitAnswer'), text: z.string().trim().max(FINAL_ANSWER_MAX_LENGTH) }),
  z.object({ type: z.literal('giveSecret'), targetId: Id }),
  z.object({ type: z.literal('choosePrice'), price: Amount }),
  z.object({ type: z.literal('stake'), bid: BidInput }),
  z.object({ type: z.literal('chooseOption'), label: z.string().max(FINAL_ANSWER_MAX_LENGTH) }),
  z.object({ type: z.literal('removeTheme'), themeIndex: Index }),
  z.object({ type: z.literal('groupStake'), amount: Amount }),
  z.object({ type: z.literal('groupAnswer'), text: z.string().trim().max(FINAL_ANSWER_MAX_LENGTH) }),
  z.object({ type: z.literal('rate'), stars: Stars }),
]);
export type PlayerIntent = z.infer<typeof PlayerIntent>;

export const Address = z.object({
  /** IPv4. */
  address: z.string(),
  /** Имя сетевого интерфейса. */
  interfaceName: z.string(),
});
export type Address = z.infer<typeof Address>;

/** Адреса сервера для QR, шлёт сервер хосту (не часть State). */
export const HostAddresses = z.object({
  addresses: z.array(Address),
  /** Выбранный адрес (`address`). */
  selected: z.string(),
  /** `http://<selected>:<PUBLIC_PORT>/join/<code>` */
  joinUrl: z.string(),
});
export type HostAddresses = z.infer<typeof HostAddresses>;

/**
 * Реестр событий клиент → сервер: схема payload и схема данных ack (`data` в `{ ok: true, data }`).
 * Единственный источник для ClientToServerEvents, `handle()` и клиента.
 * Права: `host:*` — только сокет, прошедший `room:create` или `host:resume`.
 * После успешных join/resume сервер сам шлёт сокету его view.
 */
export const clientEvents = {
  /** Сверка часов: клиент меряет RTT до ответа и считает смещение (connection, З12). Роль не нужна. */
  'clock:sync': { payload: Empty, ack: z.object({ serverNow: z.number() }) },
  /** Сокет становится хостом новой комнаты; сервер шлёт `view:host` и `host:addresses`. */
  'room:create': { payload: Empty, ack: z.object({ code: RoomCode, hostToken: Token }) },
  /** Возврат хоста в комнату (после перезагрузки/обрыва). Неверный код или токен → `not_found`. */
  'host:resume': { payload: z.object({ code: RoomCodeInput, hostToken: Token }), ack: Empty },
  /** Активные комнаты сервера (только loopback): пульт, потерявший сессию, может взять любую. */
  'host:listRooms': { payload: Empty, ack: z.object({ rooms: z.array(RoomSummary) }) },
  /** Взять комнату (только loopback): новый токен ведущего, прежние пульты вытесняются (`host:replaced`). */
  'host:takeOver': { payload: z.object({ code: RoomCodeInput }), ack: z.object({ code: RoomCode, hostToken: Token }) },
  /** Общий экран подключается по коду комнаты; получает `view:screen`. */
  'screen:join': { payload: z.object({ code: RoomCodeInput }), ack: Empty },
  'screen:packPreview': { payload: Empty, ack: z.object({ preview: ScreenPackPreview.nullable() }) },
  /** Вход игрока. Комната полна → ack-ошибка `room_full`. */
  'player:join': {
    payload: z.object({ code: RoomCodeInput, name: PlayerName }),
    ack: z.object({ playerId: Id, token: Token }),
  },
  /** Возврат игрока на своё место (тот же цвет и счёт). Неверный токен → `not_found`. */
  'player:resume': {
    payload: z.object({ code: RoomCodeInput, token: Token }),
    ack: z.object({ playerId: Id }),
  },
  /** Игрок сам выходит из лобби, чтобы войти с другим именем. В игре → `player_connected`. */
  'player:leave': { payload: Empty, ack: Empty },
  /** Отключённые игроки, на чьё место можно вернуться без токена (форма имени). */
  'player:claimable': {
    payload: z.object({ code: RoomCodeInput }),
    ack: z.object({ players: z.array(PlayerPublic.pick({ id: true, name: true, color: true })) }),
  },
  /**
   * «Это я»: запрос ведущему вернуть место отключённого игрока. Ответ придёт событием `player:claimed`
   * или `player:claimRejected`. Подключён — `player_connected`, запрос уже есть — `claim_pending`.
   */
  'player:claim': { payload: z.object({ code: RoomCodeInput, playerId: Id }), ack: Empty },
  'host:resolveClaim': { payload: z.object({ claimId: Id, accept: z.boolean() }), ack: Empty },
  'host:removePlayer': { payload: z.object({ playerId: Id }), ack: Empty },
  'host:packInfo': { payload: Empty, ack: z.object({ pack: PackInfo.nullable() }) },
  /** Законченные партии, новые первыми; без лога ответов. */
  'host:history': { payload: Empty, ack: z.object({ games: z.array(GameSummary) }) },
  /** Лог ответов партии; файла нет или он битый — `not_found`. */
  'host:historyGame': { payload: z.object({ id: GameId }), ack: z.object({ answers: z.array(AnswerRecord) }) },
  'host:deleteHistoryGame': { payload: z.object({ id: GameId }), ack: Empty },
  'host:clearHistory': { payload: Empty, ack: Empty },
  /** `address` должен быть из списка `host:addresses`, иначе `address_not_found`; сервер шлёт обновлённый `host:addresses`. */
  'host:setAddress': { payload: z.object({ address: z.string().min(1).max(64) }), ack: Empty },
  /** Действие ведущего в игре (только хост). */
  'host:action': { payload: HostIntent, ack: Empty },
  'host:mediaCommand': { payload: MediaCommand, ack: Empty },
  'screen:mediaStatus': { payload: MediaStatus, ack: Empty },
  /** Экран показал вопрос до конца: текст прочитан, звук и видео доиграли. `context` — `mediaContext` из его view. */
  'screen:questionShown': { payload: z.object({ context: MediaContext }), ack: Empty },
  /** Действие игрока в вопросе, спецвопросе или финале (только сокет игрока; очерёдность проверяет reducer). */
  'player:action': { payload: PlayerIntent, ack: Empty },
  /** Сообщение ИИ-ведущему. Пауза после прошлого не прошла — `too_many_requests`, ведёт человек или лобби — `wrong_phase`. */
  'player:say': { payload: z.object({ text: z.string().trim().min(1).max(SAY_MAX_LENGTH) }), ack: Empty },
  /** Нажатие кнопки; время фиксирует сервер. */
  'player:buzz': { payload: Empty, ack: Empty },
} as const;

export type ClientEventName = keyof typeof clientEvents;
type ClientEvents = typeof clientEvents;

/** Тип payload на проводе (до разбора схемой). */
export type ClientPayload<E extends ClientEventName> = z.input<ClientEvents[E]['payload']>;
/** Payload после валидации — то, что получает обработчик. */
export type ClientParsedPayload<E extends ClientEventName> = z.output<ClientEvents[E]['payload']>;
/** Данные успешного ack. */
export type AckData<E extends ClientEventName> = z.output<ClientEvents[E]['ack']>;

export type ClientToServerEvents = {
  [E in ClientEventName]: (payload: ClientPayload<E>, ack: (response: Ack<AckData<E>>) => void) => void;
};

/** Схема полного ответа ack для события (для клиента, парсящего ответ). */
export function ackSchema<E extends ClientEventName>(event: E) {
  return z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), data: clientEvents[event].ack }),
    z.object({ ok: z.literal(false), error: AckError }),
  ]);
}

const ScreenJoinUrl = z.object({ joinUrl: z.string() });
type ScreenJoinUrl = z.infer<typeof ScreenJoinUrl>;

/** Сообщение игрока ведущему — всем на экране; `from` — id игрока. */
const ScreenMessage = z.object({ from: Id, text: z.string() });
export type ScreenMessage = z.infer<typeof ScreenMessage>;
/** Фраза ИИ-ведущего; `null` — на сообщения игроков он промолчал. */
const ScreenRemark = z.object({ text: z.string().nullable() });
export type ScreenRemark = z.infer<typeof ScreenRemark>;

/** События сервер → клиент. */
export const serverEvents = {
  'view:host': HostView,
  'view:screen': ScreenView,
  'view:player': PlayerView,
  'host:addresses': HostAddresses,
  'screen:mediaCommand': MediaCommand,
  'host:mediaStatus': MediaStatus,
  'screen:message': ScreenMessage,
  'screen:remark': ScreenRemark,
  /** Игрока удалил ведущий или он вышел сам: сокет остаётся, но игрока в комнате больше нет (клиент очищает токен). */
  'player:removed': Empty,
  /** Комнату взял другой пульт: этот больше не ведущий, его действия получают `forbidden`. */
  'host:replaced': Empty,
  /** Ведущий подтвердил «Это я»: новый токен игрока (прежние отозваны), дальше — `player:resume`. */
  'player:claimed': z.object({ playerId: Id, token: Token }),
  /** Запрос «Это я» снят: ведущий отклонил или игрок вернулся сам. */
  'player:claimRejected': Empty,
  /** Ссылка входа для QR на общем экране: после `screen:join` и при каждой смене адреса (`host:setAddress`). */
  'screen:joinUrl': ScreenJoinUrl,
} as const;

export type ServerToClientEvents = {
  [E in keyof typeof serverEvents]: (payload: z.output<(typeof serverEvents)[E]>) => void;
};
