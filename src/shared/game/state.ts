import { z } from 'zod';
import { Pack } from '../pack/index.ts';
import {
  MAX_PLAYERS,
  PLAYER_COLOR_COUNT,
  PLAYER_NAME_MAX_LENGTH,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  UNDO_HISTORY_DEPTH,
} from './config.ts';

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

/** Выбранный пакет (ссылка); полный Pack лежит в `Game.pack` после старта. */
export const PackRef = z.object({
  id: z.string().min(1).max(64),
  name: z.string(),
});
export type PackRef = z.infer<typeof PackRef>;

/** Нажатие кнопки: время получения сервером. */
export const Buzz = z.object({ playerId: ParticipantId, at: z.number() });
export type Buzz = z.infer<typeof Buzz>;

/** Фальстарты: игрок → время первого раннего нажатия. */
const FalseStarts = z.record(ParticipantId, z.number());

/** Шаг вопроса. */
export const Step = z.discriminatedUnion('kind', [
  /** Контент показан, кнопки закрыты. */
  z.object({ kind: z.literal('reading'), falseStarts: FalseStarts }),
  /** Кнопки открыты; непустой `buzzes` — идёт окно одновременных нажатий. */
  z.object({ kind: z.literal('open'), openedAt: z.number(), falseStarts: FalseStarts, buzzes: z.array(Buzz) }),
  /** Отвечает победитель; `buzzes` — все нажатия (для показа отставания). */
  z.object({ kind: z.literal('answering'), playerId: ParticipantId, startedAt: z.number(), buzzes: z.array(Buzz) }),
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
]);
export type Step = z.infer<typeof Step>;

/** Шаг финала. */
export const FinalStep = z.discriminatedUnion('kind', [
  /** Вычёркивание темы: `turnId` — чей ход, `startedAt` — начало хода (для таймера). */
  z.object({ kind: z.literal('remove'), turnId: ParticipantId, startedAt: z.number() }),
  z.object({ kind: z.literal('stake'), startedAt: z.number() }),
  z.object({ kind: z.literal('answer'), startedAt: z.number() }),
  z.object({ kind: z.literal('judge') }),
  z.object({ kind: z.literal('reveal') }),
]);
export type FinalStep = z.infer<typeof FinalStep>;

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
  /** Порядок раскрытия (по возрастанию счёта). */
  revealOrder: z.array(ParticipantId),
  /** Сколько участников из `revealOrder` уже раскрыто. */
  revealed: z.int().nonnegative(),
  step: FinalStep,
});
export type FinalPhase = z.infer<typeof FinalPhase>;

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
    /** Итоги ответов в этом вопросе по порядку (публичные данные). */
    results: z.array(z.object({ playerId: ParticipantId, correct: z.boolean(), delta: z.int() })).default([]),
    step: Step,
  }),
  FinalPhase,
  z.object({ kind: z.literal('finished') }),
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
});
export type Snapshot = z.infer<typeof Snapshot>;

/** Состояние партии; `null` в лобби. */
export const Game = z.object({
  pack: Pack,
  roundIndex: z.int().nonnegative(),
  /** Ключи `${themeIndex}:${questionIndex}` сыгранных вопросов текущего раунда. */
  played: z.array(z.string()),
  /** У кого ход. */
  chooserId: ParticipantId.nullable(),
  stats: z.record(ParticipantId, PlayerStats),
  history: z.array(Snapshot).max(UNDO_HISTORY_DEPTH),
});
export type Game = z.infer<typeof Game>;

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
  game: Game.nullable(),
});
export type State = z.infer<typeof State>;

export function createLobby(code: RoomCode): State {
  return { code, players: [], spectators: [], pack: null, phase: { kind: 'lobby' }, game: null };
}
