import { z } from 'zod';
import { Pack } from '../pack/index.ts';
import {
  ATTITUDE_LIMIT,
  ATTITUDE_NOTE_MAX_LENGTH,
  MAX_PLAYERS,
  PLAYER_COLOR_COUNT,
  PLAYER_NAME_MAX_LENGTH,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  UNDO_HISTORY_DEPTH,
} from './config.ts';

/** Идентификатор игрока или пакета в состоянии; генерирует сервер. */
export const ParticipantId = z.string().min(1).max(64);

/** Код комнаты: ROOM_CODE_LENGTH заглавных латинских букв. */
export const RoomCode = z.string().regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`));
export type RoomCode = z.infer<typeof RoomCode>;

/** Имя игрока: пробелы по краям обрезаются, 1–24 символа. */
export const PlayerName = z.string().trim().min(1).max(PLAYER_NAME_MAX_LENGTH);

const PlayerColor = z.int().min(0).max(PLAYER_COLOR_COUNT - 1);

export const Player = z.object({
  id: ParticipantId,
  name: PlayerName,
  /** Набранное имя без суффикса уникальности « 2» — чтобы узнавать игрока в разных играх; нет — как `name`. */
  enteredName: PlayerName.optional(),
  color: PlayerColor,
  score: z.number(),
  connected: z.boolean(),
});
export type Player = z.infer<typeof Player>;

/** Выбранный пакет (ссылка); полный Pack лежит в `Game.pack` после старта. */
export const PackRef = z.object({
  id: z.string().min(1).max(64),
  name: z.string(),
});
export type PackRef = z.infer<typeof PackRef>;

/** Нажатие кнопки: время получения сервером. */
const Buzz = z.object({ playerId: ParticipantId, at: z.number() });
type Buzz = z.infer<typeof Buzz>;

/**
 * Настройки партии (меняются в любой фазе). Время в секундах, раунд — в минутах (0 — без ограничения).
 * Без `openButtons` приходят только старые вкладки и сохранения: у них кнопки открывал ведущий.
 */
export const GameSettings = z.object({
  /** Время на нажатие кнопки после открытия. */
  buzzSec: z.int().min(1).max(60),
  /** Время на ответ (только показ). */
  answerSec: z.int().min(5).max(180),
  /** То же для вопроса одного игрока: кот, аукцион, без риска. */
  specialSec: z.int().min(5).max(180).default(30),
  /** Время раунда; 0 — без ограничения. */
  roundMin: z.int().min(0).max(180),
  /** Время на ставку в аукционе. */
  stakeSec: z.int().min(5).max(120),
  finalRemoveSec: z.int().min(5).max(120),
  finalStakeSec: z.int().min(5).max(120),
  finalAnswerSec: z.int().min(10).max(300),
  /** После неверного ответа: `rebuzz` — кнопки открываются заново, `queue` — отвечает следующий из нажавших. */
  answerOrder: z.enum(['rebuzz', 'queue']).default('rebuzz'),
  /** Показывать ли счёт на общем экране и телефонах игроков. */
  showPlayerScores: z.boolean().default(true),
  /** Показывать ли нижнюю панель участников на общем экране во время игры. */
  showScreenParticipants: z.boolean().default(true),
  /** Показывать ли тему и цену перед вопросом (`QUESTION_INTRO_MS`); выключено — вопрос виден сразу. */
  showQuestionIntro: z.boolean().default(true),
  /** Кто открывает кнопки: ведущий или сами через `openDelaySec` после показа вопроса (0 — сразу). */
  openButtons: z.enum(['host', 'auto']).default('host'),
  openDelaySec: z.int().min(0).max(60).default(0),
  /** При `openButtons: 'auto'` — когда идёт время вопроса: после его полного показа (`shownAt`) или сразу с начала шага. */
  questionTimer: z.enum(['afterShow', 'now']).default('now'),
  /** Обычные вопросы с вариантами играют все (как `forAll`), а не первый нажавший. */
  optionsForAll: z.boolean().default(false),
});
export type GameSettings = z.infer<typeof GameSettings>;

export const DEFAULT_SETTINGS: GameSettings = {
  buzzSec: 20,
  answerSec: 10,
  specialSec: 30,
  roundMin: 0,
  stakeSec: 30,
  finalRemoveSec: 30,
  finalStakeSec: 30,
  finalAnswerSec: 45,
  answerOrder: 'rebuzz',
  showPlayerScores: true,
  showScreenParticipants: true,
  showQuestionIntro: true,
  openButtons: 'auto',
  openDelaySec: 0,
  questionTimer: 'now',
  optionsForAll: false,
};

/** Настройки автоведущего, пока их не меняли: ответ печатают, поэтому времени на него больше. */
export const AUTO_SETTINGS: GameSettings = { ...DEFAULT_SETTINGS, answerSec: 30, openButtons: 'auto', questionTimer: 'afterShow' };

/** Кто ведёт игру: человек с пульта или программа (`autoHostMove`). */
export const HostMode = z.enum(['human', 'auto']);
export type HostMode = z.infer<typeof HostMode>;

/** Короткое объяснение вердикта модели: только для ведущего, до показа ответа оно его выдаёт. */
export const JudgeReason = z.string().max(200);

/** Шаг вопроса. */
/** Причина ожидания показа ответа. `noBuzz` и `correct` читаются из сохранений прежних версий. */
export const AwaitRevealReason = z.enum(['noBuzz', 'allWrong', 'correct', 'wrong']);
export type AwaitRevealReason = z.infer<typeof AwaitRevealReason>;

export const Step = z.discriminatedUnion('kind', [
  /**
   * Контент показан, кнопки закрыты; `startedAt` — начало чтения (для автооткрытия).
   * `intro` — сначала только тема и цена: экран и игроки контента ещё не получают, `startedAt` — начало показа.
   */
  z.object({ kind: z.literal('reading'), startedAt: z.number().default(0), intro: z.boolean().optional() }),
  /** Кнопки открыты; непустой `buzzes` — идёт окно одновременных нажатий. */
  z.object({
    kind: z.literal('open'),
    openedAt: z.number(),
    buzzes: z.array(Buzz),
    /** Отсчёт закончился, но кнопки ещё открыты. */
    buzzTimedOut: z.literal(true).optional(),
  }),
  /** Отвечает победитель; `buzzes` — все нажатия (для показа отставания). */
  z.object({
    kind: z.literal('answering'),
    playerId: ParticipantId,
    startedAt: z.number(),
    buzzes: z.array(Buzz),
    /** Письменный ответ при автоведущем: с ним шаг ждёт вердикта. */
    text: z.string().optional(),
    /** Модель не смогла его оценить: решает человек. */
    judgeFailed: z.literal(true).optional(),
  }),
  /**
   * Вопрос закончен, ответ ещё не показан: кнопки закрыты, ответ видит только ведущий,
   * он открывает его действием `reveal`. `wrong` — неверный ответ в вопросе с одним отвечающим.
   */
  z.object({ kind: z.literal('awaitReveal'), reason: AwaitRevealReason }),
  /** Показ ответа. */
  z.object({ kind: z.literal('reveal') }),
  /** Выбирающий отдаёт вопрос (`secret*`). */
  z.object({ kind: z.literal('secretGive') }),
  /** Получивший вопрос выбирает цену. */
  z.object({ kind: z.literal('secretPrice'), playerId: ParticipantId }),
  /** Аукцион: `order` — порядок хода, `bid` — текущая ставка, `passed` — спасовавшие. */
  z.object({
    kind: z.literal('stake'),
    order: z.array(ParticipantId),
    /** Чей ход ставить. */
    turnId: ParticipantId,
    turnStartedAt: z.number(),
    bid: z.object({ playerId: ParticipantId, amount: z.int().nonnegative(), allIn: z.boolean() }).nullable(),
    passed: z.array(ParticipantId),
  }),
  /** Ставка всех: участники тайно ставят, вопрос ещё скрыт. */
  z.object({ kind: z.literal('groupStake'), startedAt: z.number() }),
  /** Групповой вопрос: участники отвечают с телефонов. */
  z.object({ kind: z.literal('groupAnswer'), startedAt: z.number() }),
  /** Групповой вопрос: ведущий проверяет ответы. */
  z.object({ kind: z.literal('groupJudge') }),
  /** Ставка всех: ответы раскрываются по одному, раскрытые — в `results`; последний сразу открывает `reveal`. */
  z.object({ kind: z.literal('groupReveal') }),
]);
export type Step = z.infer<typeof Step>;

/** Шаг финала. */
const FinalStep = z.discriminatedUnion('kind', [
  /** Вычёркивание темы: `turnId` — чей ход, `startedAt` — начало хода (для таймера). */
  z.object({ kind: z.literal('remove'), turnId: ParticipantId, startedAt: z.number() }),
  z.object({ kind: z.literal('stake'), startedAt: z.number() }),
  z.object({ kind: z.literal('answer'), startedAt: z.number() }),
  z.object({ kind: z.literal('judge') }),
  z.object({ kind: z.literal('reveal') }),
]);
type FinalStep = z.infer<typeof FinalStep>;

/** Когда вопрос показан полностью: текст прочитан, звук и видео доиграли; `null` — ждём, пока сообщит экран. */
const ShownAt = z.number().nullable().default(0);

/** Проверка письменных ответов: чьи модель не смогла оценить и почему вынесла остальные вердикты. */
const Judging = {
  judgeFailed: z.array(ParticipantId).default([]),
  reasons: z.record(ParticipantId, JudgeReason).default({}),
};

/** Фаза финала: участвуют игроки со счётом > 0. */
export const FinalPhase = z.object({
  kind: z.literal('final'),
  participants: z.array(ParticipantId),
  /** Индексы вычеркнутых тем. */
  removed: z.array(z.int().nonnegative()),
  /** Оставшаяся тема; `null`, пока идёт вычёркивание. */
  themeIndex: z.int().nonnegative().nullable(),
  /** Счёт при входе в финал задаёт предел ставки для участника. */
  stakeLimits: z.record(ParticipantId, z.int().positive()).default({}),
  stakes: z.record(ParticipantId, z.int()),
  answers: z.record(ParticipantId, z.string()),
  verdicts: z.record(ParticipantId, z.boolean()),
  ...Judging,
  /** Порядок раскрытия (по возрастанию счёта). */
  revealOrder: z.array(ParticipantId),
  /** Сколько участников из `revealOrder` уже раскрыто. */
  revealed: z.int().nonnegative(),
  shownAt: ShownAt,
  step: FinalStep,
});
export type FinalPhase = z.infer<typeof FinalPhase>;

/** Групповой вопрос: отвечают все участники сразу. Поля — как в `FinalPhase`. */
const Group = z.object({
  participants: z.array(ParticipantId),
  answers: z.record(ParticipantId, z.string()),
  /** Когда отправлен ответ: ход получает автор самого раннего верного. */
  answeredAt: z.record(ParticipantId, z.number()),
  verdicts: z.record(ParticipantId, z.boolean()),
  ...Judging,
  /** Ставки `stakeAll`, `participants` тогда идут в порядке раскрытия; `null` — играют на цену вопроса. */
  stakes: z.record(ParticipantId, z.int().nonnegative()).nullable().default(null),
  /** Счёт при выборе вопроса — предел ставки. */
  stakeLimits: z.record(ParticipantId, z.number()).default({}),
});
export type Group = z.infer<typeof Group>;

/** Итог одного ответа в вопросе (публичный): кто отвечал, верно ли, на сколько изменился счёт. */
export const AnswerResult = z.object({
  playerId: ParticipantId,
  correct: z.boolean(),
  delta: z.int(),
  /** Ответ с телефона: метка варианта или текст (групповой вопрос); нет — отвечали вслух. */
  answer: z.string().optional(),
  reason: JudgeReason.optional(),
});
export type AnswerResult = z.infer<typeof AnswerResult>;

/** Фаза игры. */
export const Phase = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('lobby') }),
  /** Заставка раунда. */
  z.object({ kind: z.literal('roundIntro') }),
  /** Выбор вопроса. */
  z.object({ kind: z.literal('board') }),
  z.object({
    kind: z.literal('question'),
    themeIndex: z.int().nonnegative(),
    questionIndex: z.int().nonnegative(),
    /** Игроки, ответившие неверно: нажимать больше не могут. */
    excluded: z.array(ParticipantId),
    /** Отвечает один игрок (`noRisk`, `secret`, `stake`): выигрыш и штраф. `null` — обычный вопрос. */
    solo: z.object({ playerId: ParticipantId, win: z.int().nonnegative(), lose: z.int().nonnegative() }).nullable().default(null),
    /** Групповой вопрос; `null` — отвечает один. */
    group: Group.nullable().default(null),
    /** Итоги ответов в этом вопросе по порядку (публичные данные). */
    results: z.array(AnswerResult).default([]),
    /** Номер кадра на экране (`frameEnds`); `all` — ведущий показал все сразу. */
    frame: z.union([z.int().nonnegative(), z.literal('all')]).default(0),
    shownAt: ShownAt,
    step: Step,
  }),
  FinalPhase,
  /** `early` — ведущий завершил игру досрочно: такая партия не идёт в историю и не оценивается. */
  z.object({ kind: z.literal('finished'), early: z.literal(true).optional() }),
]);
export type Phase = z.infer<typeof Phase>;

export const PlayerStats = z.object({ correct: z.int().nonnegative(), wrong: z.int().nonnegative() });
export type PlayerStats = z.infer<typeof PlayerStats>;

/** Снимок для undo: без пакета и без списка игроков (откатываются только счёт и ход игры). */
export const Snapshot = z.object({
  phase: Phase,
  roundIndex: z.int().nonnegative(),
  played: z.array(z.string()),
  chooserId: ParticipantId.nullable(),
  stats: z.record(ParticipantId, PlayerStats),
  scores: z.record(ParticipantId, z.number()),
  /** Длина лога ответов: откат обрезает лог до неё. Нет — лог не трогается (снимок старой версии). */
  answers: z.int().nonnegative().optional(),
});
export type Snapshot = z.infer<typeof Snapshot>;

/** Оценка пакета в итогах. */
export const Stars = z.int().min(1).max(5);

/** Вердикт по ответу в логе партии; тема и номинал скопированы из пакета, чтобы лог читался без него. */
export const AnswerRecord = z.object({
  playerId: ParticipantId,
  round: z.int().nonnegative(),
  theme: z.string(),
  price: z.int(),
  correct: z.boolean(),
  delta: z.number(),
  final: z.literal(true).optional(),
  /** Какой это вопрос раунда; нет в записях старых версий. */
  cell: z.object({ theme: z.int().nonnegative(), question: z.int().nonnegative() }).optional(),
  /** Ответ с телефона: текст финала или выбранный вариант. */
  text: z.string().optional(),
});
export type AnswerRecord = z.infer<typeof AnswerRecord>;

/** Путь медиа в пакете → случайное имя файла на диске (packs, «Имена на диске»): из него строится адрес. */
export const MediaNames = z.record(z.string(), z.string());

/** Состояние партии; `null` в лобби. */
export const Game = z.object({
  /** Id партии в истории; выдаёт сервер. Пусто — комната старой версии, в историю не пишется. */
  id: z.string().max(64).default(''),
  startedAt: z.number().default(0),
  /** Когда игра пришла в итоги. */
  finishedAt: z.number().optional(),
  pack: Pack,
  media: MediaNames.default({}),
  roundIndex: z.int().nonnegative(),
  /** Ключи `${themeIndex}:${questionIndex}` сыгранных вопросов текущего раунда. */
  played: z.array(z.string()),
  /** У кого ход. */
  chooserId: ParticipantId.nullable(),
  stats: z.record(ParticipantId, PlayerStats),
  history: z.array(Snapshot).max(UNDO_HISTORY_DEPTH),
  /** Когда раунд вышел на табло (для ограничения времени раунда); `null` — раунд ещё не начат. */
  roundStartedAt: z.number().nullable().default(null),
  /** Лог вердиктов по порядку; отменённые убираются. */
  answers: z.array(AnswerRecord).default([]),
  /** Оценки игроков и ведущего в итогах. */
  ratings: z.record(ParticipantId, Stars).default({}),
  hostRating: Stars.nullable().default(null),
});
export type Game = z.infer<typeof Game>;

/** Отношение ИИ-ведущего к игроку: от −5 до +5 и его причина. Меняет только модель, игрокам не видно. */
const Attitude = z.object({
  value: z.int().min(-ATTITUDE_LIMIT).max(ATTITUDE_LIMIT),
  note: z.string().max(ATTITUDE_NOTE_MAX_LENGTH),
  /** Последнее сообщение игрока ведущему. */
  saidAt: z.number().nullable(),
});
export type Attitude = z.infer<typeof Attitude>;

/**
 * Состояние комнаты. Сохраняется в файл и читается обратно (валидация схемой).
 * Токены (hostToken, токены игроков) здесь НЕ хранятся — это забота RoomService.
 */
export const State = z.object({
  code: RoomCode,
  players: z.array(Player).max(MAX_PLAYERS),
  pack: PackRef.nullable(),
  phase: Phase,
  game: Game.nullable(),
  hostMode: HostMode.default('human'),
  /** Действующие настройки; у второго режима свои, `setHostMode` меняет их местами. */
  settings: GameSettings.default(DEFAULT_SETTINGS),
  idleSettings: GameSettings.default(AUTO_SETTINGS),
  /** Начало текущего шага: от него автоведущий отсчитывает свой ход. */
  stepAt: z.number().default(0),
  /** Когда показан ответ: текст прочитан, звук и видео доиграли; `null` — ждём, пока сообщит экран. */
  revealShownAt: ShownAt,
  /** Ведущий отключился: с этого момента игра стоит (connection, «Отключение ведущего»); `null` — идёт. */
  pausedAt: z.number().nullable().default(null),
  /** Открыт ли хоть один общий экран: без него ждать конца звука и видео не от кого. */
  screenConnected: z.boolean().default(false),
  /** Живёт вместе с комнатой: «Сыграть ещё» и отмена его не сбрасывают. */
  attitudes: z.record(ParticipantId, Attitude).default({}),
});
export type State = z.infer<typeof State>;

export function createLobby(code: RoomCode): State {
  return {
    code, players: [], pack: null, phase: { kind: 'lobby' }, game: null, hostMode: 'human', settings: DEFAULT_SETTINGS,
    idleSettings: AUTO_SETTINGS, stepAt: 0, revealShownAt: 0, pausedAt: null, screenConnected: false, attitudes: {},
  };
}
