import type { Action } from './actions.ts';
import { enterFinal, playFinal } from './final.ts';
import { initialStep, playSpecial } from './special.ts';
import type { Pack, Round } from '../pack/index.ts';
import {
  BUZZ_TIMEOUT_MS,
  BUZZ_WINDOW_MS,
  FALSE_START_PENALTY_MS,
  MAX_PLAYERS,
  PLAYER_COLOR_COUNT,
  PLAYER_NAME_MAX_LENGTH,
  UNDO_HISTORY_DEPTH,
} from './config.ts';
import type { RuleError } from './errors.ts';
import type { Game, Phase, PlayerStats, Snapshot, State, Step } from './state.ts';

import type { ReduceResult } from './result.ts';
export type { ReduceResult } from './result.ts';

function fail(code: RuleError['code'], message: string): ReduceResult {
  return { ok: false, error: { code, message } };
}

function ok(state: State): ReduceResult {
  return { ok: true, state };
}

/** Первый свободный цвет игрока. Вызывается, только пока игроков меньше MAX_PLAYERS. */
export function firstFreeColor(state: State): number {
  const used = new Set(state.players.map((player) => player.color));
  for (let color = 0; color < PLAYER_COLOR_COUNT; color++) {
    if (!used.has(color)) return color;
  }
  throw new Error('no free color');
}

/**
 * Имя, уникальное среди игроков (без учёта регистра): при совпадении добавляется суффикс « 2», « 3»…
 * Зрители в сравнении не участвуют.
 */
export function uniqueName(name: string, taken: readonly string[]): string {
  const lower = new Set(taken.map((item) => item.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = name.slice(0, PLAYER_NAME_MAX_LENGTH - suffix.length).trimEnd() + suffix;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

const NOT_IN_LOBBY = 'Это действие доступно только в лобби.';

export function reduce(state: State, action: Action): ReduceResult {
  if (state.phase.kind === 'final' && state.game) {
    switch (action.type) {
      case 'next':
      case 'finalJudge':
      case 'removeTheme':
        return playFinal(state, state.phase, pushHistory(state, state.game), action);
      case 'timeout':
      case 'finalStake':
      case 'finalAnswer':
        return playFinal(state, state.phase, state.game, action);
      case 'skipRound':
        return ok(withHistory(state, state.game, { kind: 'finished' }));
    }
  }
  switch (action.type) {
    case 'playerJoin': {
      if (state.players.length >= MAX_PLAYERS) return fail('room_full', 'В комнате уже максимум игроков.');
      if (isKnownId(state, action.playerId)) return fail('already_joined', 'Участник уже в комнате.');
      const name = uniqueName(action.name, state.players.map((player) => player.name));
      const player = { id: action.playerId, name, color: firstFreeColor(state), score: 0, connected: true };
      return ok({ ...state, players: [...state.players, player] });
    }
    case 'spectatorJoin': {
      if (isKnownId(state, action.spectatorId)) return fail('already_joined', 'Участник уже в комнате.');
      const spectator = { id: action.spectatorId, name: action.name, connected: true };
      return ok({ ...state, spectators: [...state.spectators, spectator] });
    }
    case 'setConnected': {
      const { id, connected } = action;
      if (state.players.some((player) => player.id === id)) {
        return ok({
          ...state,
          players: state.players.map((player) => (player.id === id ? { ...player, connected } : player)),
        });
      }
      if (state.spectators.some((spectator) => spectator.id === id)) {
        return ok({
          ...state,
          spectators: state.spectators.map((spectator) => (spectator.id === id ? { ...spectator, connected } : spectator)),
        });
      }
      return fail('participant_not_found', 'Участник не найден.');
    }
    case 'removeSpectator': {
      if (!state.spectators.some((spectator) => spectator.id === action.spectatorId)) {
        return fail('participant_not_found', 'Зритель не найден.');
      }
      return ok({ ...state, spectators: state.spectators.filter((spectator) => spectator.id !== action.spectatorId) });
    }
    case 'removePlayer': {
      if (!isLobby(state)) return fail('not_in_lobby', NOT_IN_LOBBY);
      if (!state.players.some((player) => player.id === action.playerId)) {
        return fail('player_not_found', 'Игрок не найден.');
      }
      return ok({ ...state, players: state.players.filter((player) => player.id !== action.playerId) });
    }
    case 'renamePlayer': {
      if (!state.players.some((player) => player.id === action.playerId)) {
        return fail('player_not_found', 'Игрок не найден.');
      }
      const others = state.players.filter((player) => player.id !== action.playerId).map((player) => player.name);
      const name = uniqueName(action.name, others);
      return ok({
        ...state,
        players: state.players.map((player) => (player.id === action.playerId ? { ...player, name } : player)),
      });
    }
    case 'selectPack': {
      if (!isLobby(state)) return fail('not_in_lobby', NOT_IN_LOBBY);
      return ok({ ...state, pack: action.pack });
    }
    case 'startGame':
      return startGame(state, action);
    case 'next':
      return next(state, action.at);
    case 'pick':
      return pick(state, action);
    case 'openButtons': {
      const q = questionOf(state);
      if (!q.ok) return q.result;
      if (q.phase.step.kind !== 'reading') return fail('wrong_phase', WRONG_PHASE);
      const step: Step = { kind: 'open', openedAt: action.at, falseStarts: q.phase.step.falseStarts, buzzes: [] };
      return ok(withHistory(state, q.game, { ...q.phase, step }));
    }
    case 'buzz':
      return buzz(state, action);
    case 'timeout':
      if (state.phase.kind === 'question' && state.phase.step.kind === 'stake' && state.game)
        return playSpecial(state, state.phase, state.game, action);
      return timeout(state, action);
    case 'judge':
      return judge(state, action);
    case 'reveal': {
      const q = questionOf(state);
      if (!q.ok) return q.result;
      if (!['reading', 'open', 'answering'].includes(q.phase.step.kind)) return fail('wrong_phase', WRONG_PHASE);
      return ok(withHistory(state, q.game, { ...q.phase, step: { kind: 'reveal' } }));
    }
    case 'adjustScore': {
      const game = state.game;
      if (!game || state.phase.kind === 'lobby') return fail('not_playing', NOT_PLAYING);
      if (!state.players.some((player) => player.id === action.playerId)) {
        return fail('player_not_found', 'Игрок не найден.');
      }
      const players = state.players.map((player) =>
        player.id === action.playerId ? { ...player, score: action.score } : player,
      );
      return ok({ ...state, players, game: pushHistory(state, game) });
    }
    case 'skipRound': {
      const game = state.game;
      if (!game || state.phase.kind === 'lobby') return fail('not_playing', NOT_PLAYING);
      if (state.phase.kind === 'finished') return fail('wrong_phase', WRONG_PHASE);
      return ok(advanceRound(state, pushHistory(state, game), action.at));
    }
    case 'undo':
      return undo(state, action.at);

    case 'giveSecret':
    case 'choosePrice':
    case 'stake':
      if (state.phase.kind === 'question' && state.game)
        return playSpecial(state, state.phase, pushHistory(state, state.game), action);
      return fail('wrong_phase', WRONG_PHASE);
    case 'removeTheme':
    case 'finalStake':
    case 'finalAnswer':
    case 'finalJudge':
      return fail('wrong_phase', WRONG_PHASE);
    case 'resetToLobby':
      if (state.phase.kind !== 'finished') return fail('wrong_phase', WRONG_PHASE);
      return ok({
        ...state,
        phase: { kind: 'lobby' },
        game: null,
        players: state.players.map((player) => ({ ...player, score: 0 })),
      });
  }
}

const NOT_PLAYING = 'Игра ещё не началась.';
const WRONG_PHASE = 'Сейчас это действие недоступно.';

type QuestionPhase = Extract<Phase, { kind: 'question' }>;
type StartGameAction = Extract<Action, { type: 'startGame' }>;
type PickAction = Extract<Action, { type: 'pick' }>;
type BuzzAction = Extract<Action, { type: 'buzz' }>;
type TimeoutAction = Extract<Action, { type: 'timeout' }>;
type JudgeAction = Extract<Action, { type: 'judge' }>;

const cellKey = (themeIndex: number, questionIndex: number): string => `${themeIndex}:${questionIndex}`;

/** Обычный раунд хотя бы с одним вопросом. Финал и пустые раунды пропускаются. */
function isPlayable(round: Round): boolean {
  return round.kind === 'standard' && round.themes.some((theme) => theme.questions.length > 0);
}

/** Индекс следующего играбельного раунда после `from` или -1. */
function nextPlayableRound(pack: Pack, from: number): number {
  for (let index = from + 1; index < pack.rounds.length; index++) {
    const round = pack.rounds[index];
    if (round && isPlayable(round)) return index;
  }
  return -1;
}

function totalQuestions(round: Round): number {
  return round.themes.reduce((sum, theme) => sum + theme.questions.length, 0);
}

function snapshotOf(state: State, game: Game): Snapshot {
  return {
    phase: state.phase,
    roundIndex: game.roundIndex,
    played: game.played,
    chooserId: game.chooserId,
    stats: game.stats,
    scores: Object.fromEntries(state.players.map((player) => [player.id, player.score])),
  };
}

/** Игра с новой записью в истории (снимок текущего состояния). */
function pushHistory(state: State, game: Game): Game {
  return { ...game, history: [...game.history, snapshotOf(state, game)].slice(-UNDO_HISTORY_DEPTH) };
}

/** Новое состояние с записью в историю и новой фазой вопроса. */
function withHistory(state: State, game: Game, phase: Phase): State {
  return { ...state, phase, game: pushHistory(state, game) };
}

type QuestionContext =
  | { ok: true; game: Game; phase: QuestionPhase }
  | { ok: false; result: ReduceResult };

/** Игра в фазе вопроса, иначе ошибка (`not_playing` в лобби, `wrong_phase` в остальных фазах). */
function questionOf(state: State): QuestionContext {
  const { game, phase } = state;
  if (!game || phase.kind === 'lobby') return { ok: false, result: fail('not_playing', NOT_PLAYING) };
  if (phase.kind !== 'question') return { ok: false, result: fail('wrong_phase', WRONG_PHASE) };
  return { ok: true, game, phase };
}

function questionPrice(game: Game, phase: QuestionPhase): number {
  return game.pack.rounds[game.roundIndex]?.themes[phase.themeIndex]?.questions[phase.questionIndex]?.price ?? 0;
}

function zeroStats(state: State): Record<string, PlayerStats> {
  return Object.fromEntries(state.players.map((player) => [player.id, { correct: 0, wrong: 0 }]));
}

function startGame(state: State, action: StartGameAction): ReduceResult {
  if (state.phase.kind !== 'lobby') return fail('not_in_lobby', NOT_IN_LOBBY);
  if (!state.pack) return fail('no_pack', 'Сначала выберите пакет.');
  const count = state.players.length;
  if (count === 0) return fail('no_players', 'Нужен хотя бы один игрок.');
  const chooser = state.players[Math.min(count - 1, Math.floor(action.random * count))];
  const first = nextPlayableRound(action.pack, -1);
  const game: Game = {
    pack: action.pack,
    roundIndex: Math.max(first, 0),
    played: [],
    chooserId: chooser?.id ?? null,
    stats: zeroStats(state),
    history: [],
  };
  return ok({
    ...state,
    players: state.players.map((player) => ({ ...player, score: 0 })),
    phase: { kind: first < 0 ? 'finished' : 'roundIntro' },
    game,
  });
}

/** Переход к следующему играбельному раунду (заставка) или к итогам. */
function advanceRound(state: State, game: Game, at: number): State {
  for (let index = game.roundIndex + 1; index < game.pack.rounds.length; index++) {
    const round = game.pack.rounds[index];
    if (!round || !round.themes.some(theme => theme.questions.length)) continue;
    const phase: Phase = round.kind === 'final' ? enterFinal(round, state.players, at) : { kind: 'roundIntro' };
    if (phase.kind === 'finished') continue;
    return { ...state, phase, game: { ...game, roundIndex: index, played: [] } };
  }
  return { ...state, phase: { kind: 'finished' }, game };
}

function next(state: State, at: number): ReduceResult {
  const { game, phase } = state;
  if (!game || phase.kind === 'lobby') return fail('not_playing', NOT_PLAYING);
  if (phase.kind === 'roundIntro') return ok(withHistory(state, game, { kind: 'board' }));
  if (phase.kind !== 'question' || phase.step.kind !== 'reveal') return fail('wrong_phase', WRONG_PHASE);
  const played = [...game.played, cellKey(phase.themeIndex, phase.questionIndex)];
  const round = game.pack.rounds[game.roundIndex];
  const updated: Game = { ...game, played, history: pushHistory(state, game).history };
  if (round && played.length < totalQuestions(round)) return ok({ ...state, phase: { kind: 'board' }, game: updated });
  return ok(advanceRound(state, updated, at));
}

function pick(state: State, action: PickAction): ReduceResult {
  const { game, phase } = state;
  if (!game || phase.kind === 'lobby') return fail('not_playing', NOT_PLAYING);
  if (phase.kind !== 'board') return fail('wrong_phase', WRONG_PHASE);
  if (action.playerId !== undefined && action.playerId !== game.chooserId) {
    return fail('not_your_turn', 'Сейчас не ваш ход.');
  }
  const question = game.pack.rounds[game.roundIndex]?.themes[action.themeIndex]?.questions[action.questionIndex];
  if (!question) return fail('question_not_found', 'Такого вопроса нет.');
  if (game.played.includes(cellKey(action.themeIndex, action.questionIndex))) {
    return fail('question_played', 'Этот вопрос уже сыгран.');
  }
  const solo = question.type === 'noRisk' && game.chooserId !== null
    ? { playerId: game.chooserId, win: 2 * question.price, lose: 0 }
    : null;
  return ok(
    withHistory(state, game, {
      kind: 'question',
      themeIndex: action.themeIndex,
      questionIndex: action.questionIndex,
      excluded: [],
      solo,
      step: solo
        ? { kind: 'answering', playerId: solo.playerId, startedAt: action.at, buzzes: [] }
        : initialStep(state, question, game.chooserId ?? '', action.at),
    }),
  );
}

function buzz(state: State, action: BuzzAction): ReduceResult {
  const { phase } = state;
  if (phase.kind !== 'question') return fail('wrong_phase', WRONG_PHASE);
  const { playerId, at } = action;
  if (!state.players.some((player) => player.id === playerId)) return fail('player_not_found', 'Игрок не найден.');
  if (phase.solo) return fail('cannot_buzz', 'На этот вопрос отвечает один игрок.');
  const { step } = phase;
  switch (step.kind) {
    case 'reading': {
      if (playerId in step.falseStarts) return ok(state);
      const falseStarts = { ...step.falseStarts, [playerId]: at };
      return ok({ ...state, phase: { ...phase, step: { ...step, falseStarts } } });
    }
    case 'open': {
      if (step.buzzes.length === 0 && at >= step.openedAt + BUZZ_TIMEOUT_MS) {
        return fail('wrong_phase', 'Время на нажатие вышло.');
      }
      if (phase.excluded.includes(playerId) || step.buzzes.some((item) => item.playerId === playerId)) {
        return fail('cannot_buzz', 'Вы уже не можете нажать кнопку.');
      }
      if (playerId in step.falseStarts && at < step.openedAt + FALSE_START_PENALTY_MS) {
        return fail('false_start', 'Фальстарт: подождите секунду.');
      }
      const buzzes = [...step.buzzes, { playerId, at }];
      return ok({ ...state, phase: { ...phase, step: { ...step, buzzes } } });
    }
    case 'answering': {
      if (phase.excluded.includes(playerId) || step.buzzes.some((item) => item.playerId === playerId)) {
        return fail('cannot_buzz', 'Вы уже не можете нажать кнопку.');
      }
      const buzzes = [...step.buzzes, { playerId, at }];
      return ok({ ...state, phase: { ...phase, step: { ...step, buzzes } } });
    }
    // TODO(stage4-reducer): нажатия в спецшагах не принимаются
    case 'reveal':
    case 'secretGive':
    case 'secretPrice':
    case 'stake':
      return fail('wrong_phase', WRONG_PHASE);
  }
}

/** Если срок не наступил или таймера нет — возвращает ту же ссылку на state. */
function timeout(state: State, action: TimeoutAction): ReduceResult {
  const { phase } = state;
  if (phase.kind !== 'question' || phase.step.kind !== 'open') return ok(state);
  const { step } = phase;
  const first = step.buzzes[0];
  if (!first) {
    if (action.at < step.openedAt + BUZZ_TIMEOUT_MS) return ok(state);
    return ok({ ...state, phase: { ...phase, step: { kind: 'reveal' } } });
  }
  const windowEnd = first.at + BUZZ_WINDOW_MS;
  if (action.at < windowEnd) return ok(state);
  const candidates = step.buzzes.filter((item) => item.at <= windowEnd);
  const winner = candidates[Math.min(candidates.length - 1, Math.floor(action.random * candidates.length))] ?? first;
  const answering: Step = { kind: 'answering', playerId: winner.playerId, startedAt: action.at, buzzes: step.buzzes };
  return ok({ ...state, phase: { ...phase, step: answering } });
}

function judge(state: State, action: JudgeAction): ReduceResult {
  const q = questionOf(state);
  if (!q.ok) return q.result;
  const { game, phase } = q;
  if (phase.step.kind !== 'answering') return fail('wrong_phase', WRONG_PHASE);
  const who = phase.step.playerId;
  const price = questionPrice(game, phase);
  const delta = action.correct ? (phase.solo?.win ?? price) : -(phase.solo?.lose ?? price);
  const players = state.players.map((player) => (player.id === who ? { ...player, score: player.score + delta } : player));
  const prev = game.stats[who] ?? { correct: 0, wrong: 0 };
  const stats = {
    ...game.stats,
    [who]: action.correct ? { ...prev, correct: prev.correct + 1 } : { ...prev, wrong: prev.wrong + 1 },
  };
  const base: Game = { ...pushHistory(state, game), stats };
  if (action.correct) {
    return ok({ ...state, players, phase: { ...phase, step: { kind: 'reveal' } }, game: { ...base, chooserId: who } });
  }
  if (phase.solo) return ok({ ...state, players, phase: { ...phase, step: { kind: 'reveal' } }, game: base });
  const excluded = [...phase.excluded, who];
  const everyoneOut = players.every((player) => excluded.includes(player.id));
  const step: Step = everyoneOut
    ? { kind: 'reveal' }
    : { kind: 'open', openedAt: action.at, falseStarts: {}, buzzes: [] };
  return ok({ ...state, players, phase: { ...phase, excluded, step }, game: base });
}

function undo(state: State, at: number): ReduceResult {
  const { game } = state;
  if (!game || state.phase.kind === 'lobby') return fail('not_playing', NOT_PLAYING);
  const snapshot = game.history[game.history.length - 1];
  if (!snapshot) return fail('nothing_to_undo', 'Нечего отменять.');
  let phase = restartTurn(snapshot.phase, at);
  if (phase.kind === 'question' && phase.step.kind === 'open') {
    // иначе таймер сработал бы сразу: окно и тайм-аут считаются от новой точки отсчёта
    phase = { ...phase, step: { ...phase.step, openedAt: at, buzzes: [], falseStarts: {} } };
  }
  const players = state.players.map((player) => {
    const score = snapshot.scores[player.id];
    return score === undefined ? player : { ...player, score };
  });
  return ok({
    ...state,
    players,
    phase,
    game: {
      ...game,
      roundIndex: snapshot.roundIndex,
      played: snapshot.played,
      chooserId: snapshot.chooserId,
      stats: snapshot.stats,
      history: game.history.slice(0, -1),
    },
  });
}

function isLobby(state: State): boolean {
  return state.phase.kind === 'lobby';
}

function isKnownId(state: State, id: string): boolean {
  return state.players.some((player) => player.id === id) || state.spectators.some((spectator) => spectator.id === id);
}

/**
 * После перезапуска сервера таймеры потеряны, а все игроки отключены: открытые кнопки и таймер ответа
 * отсчитываются заново от `at`, иначе тайм-аут сработал бы мгновенно. Иначе возвращает тот же state.
 */
function restartTurn(phase: Phase, at: number): Phase {
  if (phase.kind === 'final' && 'startedAt' in phase.step) return { ...phase, step: { ...phase.step, startedAt: at } };
  if (phase.kind === 'question' && phase.step.kind === 'stake') return { ...phase, step: { ...phase.step, turnStartedAt: at } };
  return phase;
}

export function resumeAfterRestart(state: State, at: number): State {
  const phase = restartTurn(state.phase, at);
  if (phase !== state.phase) return { ...state, phase };
  if (phase.kind !== 'question') return state;
  const { step } = phase;
  if (step.kind === 'open') return { ...state, phase: { ...phase, step: { ...step, openedAt: at, buzzes: [], falseStarts: {} } } };
  if (step.kind === 'answering') return { ...state, phase: { ...phase, step: { ...step, startedAt: at } } };
  return state;
}
