import type { Action } from './actions.ts';
import { say, setAttitudes } from './attitude.ts';
import { pendingAnswers } from './auto-host.ts';
import { enterFinal, playFinal } from './final.ts';
import { nextFrame, shownFrames } from './frames.ts';
import { firstCorrect, playGroup, startGroup, systemVerdicts } from './group.ts';
import { blockedOnPause, resumeTimes } from './pause.ts';
import { currentQuestion as shownQuestion, finishShow, markAnswerShown, markShown, showDeadline } from './show.ts';
import { answerText, checkAnswer, nextInQueue } from './rules.ts';
import { initialStep, playSpecial } from './special.ts';
import type { Pack, Question, Round } from '../pack/index.ts';
import {
  BUZZ_WINDOW_MS,
  FINAL_ANSWER_MAX_LENGTH,
  MAX_PLAYERS,
  PLAYER_COLOR_COUNT,
  PLAYER_NAME_MAX_LENGTH,
  UNDO_HISTORY_DEPTH,
} from './config.ts';
import type { RuleError } from './errors.ts';
import { AUTO_SETTINGS } from './state.ts';
import { buzzCountdownEnd, nextFrameAt, readingEnd, roundEnd } from './timers.ts';
import type { AnswerResult, FinalPhase, Game, Group, HostMode, Phase, Player, PlayerStats, Snapshot, State, Step } from './state.ts';

import type { ReduceResult } from './result.ts';
export type { ReduceResult } from './result.ts';

function fail(code: RuleError['code']): ReduceResult {
  return { ok: false, error: { code } };
}

function ok(state: State): ReduceResult {
  return { ok: true, state };
}

/** Первый свободный цвет игрока. Вызывается, только пока игроков меньше MAX_PLAYERS. */
function firstFreeColor(state: State): number {
  const used = new Set(state.players.map((player) => player.color));
  for (let color = 0; color < PLAYER_COLOR_COUNT; color++) {
    if (!used.has(color)) return color;
  }
  throw new Error('no free color');
}

/** Имя, уникальное среди игроков (без учёта регистра): при совпадении добавляется суффикс « 2», « 3»… */
export function uniqueName(name: string, taken: readonly string[]): string {
  const lower = new Set(taken.map((item) => item.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = name.slice(0, PLAYER_NAME_MAX_LENGTH - suffix.length).trimEnd() + suffix;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

export function reduce(state: State, action: Action): ReduceResult {
  const result = apply(state, action);
  // таймер сервера не должен падать: неприменимое «время вышло» оставляет состояние как есть
  if (!result.ok) return action.type === 'timeout' ? ok(state) : result;
  const shown = markShown(state, markFinished(state, result.state, action), action.at);
  return ok(markStep(state, markAnswerShown(state, shown, action.at), action.at));
}

/** Что считается одним шагом: пока ключ тот же, посторонние действия не продлевают задержку автоведущего. */
function stepKey({ phase, game, hostMode }: State): string {
  const step = phase.kind === 'question'
    ? [phase.themeIndex, phase.questionIndex, phase.step.kind, phase.results.length, phase.step.kind === 'open' && phase.step.buzzTimedOut]
    : phase.kind === 'final' ? [phase.step.kind, phase.revealed] : [];
  return [hostMode, phase.kind, game?.roundIndex, ...step].join(':');
}

function markStep(before: State, after: State, at: number): State {
  return stepKey(before) === stepKey(after) ? after : { ...after, stepAt: at };
}

/** Меняет ведущего вместе с набором настроек: у каждого режима он свой. */
function withHostMode(state: State, mode: HostMode, at: number): State {
  if (state.hostMode === mode) return state;
  const { phase } = state;
  const next: State = { ...state, hostMode: mode, settings: state.idleSettings, idleSettings: state.settings };
  if (mode === 'human') return next;
  // ответы уже сданы при человеке: с пакетом их ещё не сверяли
  const checked = <T extends FinalPhase | Group>(written: T): T => ({ ...written, verdicts: systemVerdicts(shownQuestion(state), written, mode) });
  if (phase.kind === 'final' && phase.step.kind === 'judge') return { ...next, phase: checked(phase) };
  if (phase.kind === 'question' && phase.step.kind === 'groupJudge' && phase.group) return { ...next, phase: { ...phase, group: checked(phase.group) } };
  if (phase.kind !== 'question' || phase.step.kind !== 'answering') return next;
  // до этого отвечали вслух: на письменный ответ время идёт заново
  return { ...next, phase: { ...phase, step: { ...phase.step, startedAt: at } } };
}

/** Все пути в итоги проходят здесь: время конца и отметка досрочного конца («Завершить игру»). */
function markFinished(before: State, after: State, action: Action): State {
  if (after.phase.kind !== 'finished' || before.phase.kind === 'finished' || !after.game) return after;
  const phase: Phase = action.type === 'finishGame' ? { kind: 'finished', early: true } : { kind: 'finished' };
  return { ...after, phase, game: { ...after.game, finishedAt: action.at } };
}

function apply(state: State, action: Action): ReduceResult {
  if (action.type === 'setHostConnected') {
    if (action.connected) return ok(resumeTimes(state, action.at));
    // автоведущему пульт не нужен
    return state.pausedAt === null && state.hostMode === 'human' ? ok({ ...state, pausedAt: action.at }) : ok(state);
  }
  if (action.type === 'setScreenConnected') {
    if (state.screenConnected === action.connected) return ok(state);
    return ok({ ...(action.connected ? state : finishShow(state, action.at)), screenConnected: action.connected });
  }
  if (action.type === 'questionShown') return ok(finishShow(state, action.at));
  if (action.type === 'say') return say(state, action.playerId, action.at);
  if (action.type === 'setAttitudes') return setAttitudes(state, action.changes);
  if (action.type === 'setHostMode') return ok(withHostMode(state, action.mode, action.at));
  if (state.pausedAt !== null) {
    if (action.type === 'timeout') return ok(state);
    if (blockedOnPause(action)) return fail('host_disconnected');
  }
  if (action.type === 'timeout') {
    const end = showDeadline(state);
    if (end !== null && action.at >= end) return ok(finishShow(state, action.at));
  }
  if (state.phase.kind === 'final' && state.game) {
    switch (action.type) {
      case 'next':
      case 'groupJudge':
      case 'removeTheme':
        return playFinal(state, state.phase, pushHistory(state, state.game), action);
      case 'timeout':
      case 'groupStake':
      case 'groupAnswer':
        return playFinal(state, state.phase, state.game, action);
      case 'skipRound':
        return ok(withHistory(state, state.game, { kind: 'finished' }));
    }
  }
  switch (action.type) {
    case 'playerJoin': {
      if (state.players.length >= MAX_PLAYERS) return fail('room_full');
      if (isKnownId(state, action.playerId)) return fail('already_joined');
      const name = uniqueName(action.name, state.players.map((player) => player.name));
      const player = { id: action.playerId, name, enteredName: action.name, color: firstFreeColor(state), score: 0, connected: true };
      return ok({ ...state, players: [...state.players, player] });
    }
    case 'setConnected': {
      const { id, connected } = action;
      if (state.players.some((player) => player.id === id)) {
        return ok({
          ...state,
          players: state.players.map((player) => (player.id === id ? { ...player, connected } : player)),
        });
      }
      return fail('participant_not_found');
    }
    case 'removePlayer':
      return removePlayer(state, action.playerId);
    case 'selectPack': {
      if (!isLobby(state)) return fail('not_in_lobby');
      return ok({ ...state, pack: action.pack });
    }
    case 'updateSettings':
      // в любой фазе; сроки считаются из настроек, так что идущие отсчёты подхватывают новое значение сразу
      return ok({ ...state, settings: state.hostMode === 'human' ? action.settings
        : { ...action.settings, openButtons: AUTO_SETTINGS.openButtons, questionTimer: AUTO_SETTINGS.questionTimer } });
    case 'startGame':
      return startGame(state, action);
    case 'next':
      return next(state, action.at, action.random ?? 0);
    case 'pick':
      return pick(state, action);
    case 'openButtons': {
      const q = questionOf(state);
      if (!q.ok) return q.result;
      if (q.phase.step.kind !== 'reading') return fail('wrong_phase');
      return ok(withHistory(state, q.game, { ...q.phase, step: openStep(q.phase, action.at) }));
    }
    case 'buzz':
      return buzz(state, action);
    case 'showFrames': {
      const q = questionOf(state);
      if (!q.ok) return q.result;
      const question = currentQuestion(q.game, q.phase);
      if (!question || !shownFrames(q.phase, question)) return fail('wrong_phase');
      return ok({ ...state, phase: { ...q.phase, frame: action.all ? 'all' : nextFrame(q.phase.frame, question) } });
    }
    case 'timeout': {
      const frameAt = nextFrameAt(state);
      // срок кадра всегда раньше конца отсчёта: остальное обработает следующий `timeout`
      if (frameAt !== null) return action.at < frameAt ? ok(state) : apply(state, { type: 'showFrames', at: action.at, all: false });
      if (state.phase.kind === 'question' && state.phase.step.kind === 'stake' && state.game)
        return playSpecial(state, state.phase, state.game, action);
      if (state.phase.kind === 'question' && (state.phase.step.kind === 'groupStake' || state.phase.step.kind === 'groupAnswer')) return group(state, action);
      if (state.phase.kind === 'board' && state.game) {
        const end = roundEnd(state, state.game);
        if (end === null || action.at < end) return ok(state);
        return ok(advanceRound(state, pushHistory(state, state.game), action.at, action.random));
      }
      return timeout(state, action);
    }
    case 'judge':
      return judge(state, action);
    case 'judgeFailed':
      return judgeFailed(state, action.playerId);
    case 'chooseOption':
      return chooseOption(state, action);
    case 'submitAnswer':
      return submitAnswer(state, action);
    case 'reveal': {
      const q = questionOf(state);
      if (!q.ok) return q.result;
      if (!['reading', 'open', 'answering', 'awaitReveal'].includes(q.phase.step.kind)) return fail('wrong_phase');
      return ok(withHistory(state, q.game, { ...q.phase, step: { kind: 'reveal' } }));
    }
    case 'adjustScore': {
      const game = state.game;
      if (!game || state.phase.kind === 'lobby') return fail('not_playing');
      if (!state.players.some((player) => player.id === action.playerId)) {
        return fail('player_not_found');
      }
      const players = state.players.map((player) =>
        player.id === action.playerId ? { ...player, score: action.score } : player,
      );
      return ok({ ...state, players, game: pushHistory(state, game) });
    }
    case 'skipRound': {
      const game = state.game;
      if (!game || state.phase.kind === 'lobby') return fail('not_playing');
      if (state.phase.kind === 'finished') return fail('wrong_phase');
      return ok(advanceRound(state, pushHistory(state, game), action.at, action.random ?? 0));
    }
    case 'setChooser': {
      const game = state.game;
      if (!game || state.phase.kind === 'lobby') return fail('not_playing');
      if (state.phase.kind === 'finished') return fail('wrong_phase');
      if (!state.players.some((player) => player.id === action.playerId)) return fail('player_not_found');
      return ok({ ...state, game: { ...pushHistory(state, game), chooserId: action.playerId } });
    }
    case 'finishGame': {
      const { game, phase } = state;
      if (!game || phase.kind === 'lobby') return fail('not_playing');
      if (phase.kind === 'finished') return fail('wrong_phase');
      return ok(withHistory(state, game, { kind: 'finished' }));
    }
    case 'undo': {
      const result = undo(state, action.at);
      // автоведущий сразу повторил бы отменённый ход
      return result.ok ? ok(withHostMode(result.state, 'human', action.at)) : result;
    }

    case 'giveSecret':
    case 'choosePrice':
    case 'stake':
      if (state.phase.kind === 'question' && state.game)
        return playSpecial(state, state.phase, pushHistory(state, state.game), action);
      return fail('wrong_phase');
    case 'groupStake':
    case 'groupAnswer':
    case 'groupJudge':
      return group(state, action);
    case 'removeTheme':
      return fail('wrong_phase');
    case 'resetToLobby':
      if (state.phase.kind !== 'finished') return fail('wrong_phase');
      return ok({
        ...state,
        phase: { kind: 'lobby' },
        pack: null,
        game: null,
        players: state.players.map((player) => ({ ...player, score: 0 })),
      });
    case 'rate': {
      const { game, phase } = state;
      if (!game || phase.kind !== 'finished' || phase.early) return fail('wrong_phase');
      const voter = action.by;
      if (voter === undefined) return ok({ ...state, game: { ...game, hostRating: action.stars } });
      if (!state.players.some((player) => player.id === voter)) return fail('player_not_found');
      return ok({ ...state, game: { ...game, ratings: { ...game.ratings, [voter]: action.stars } } });
    }
  }
}

type QuestionPhase = Extract<Phase, { kind: 'question' }>;
type StartGameAction = Extract<Action, { type: 'startGame' }>;
type PickAction = Extract<Action, { type: 'pick' }>;
type BuzzAction = Extract<Action, { type: 'buzz' }>;
type TimeoutAction = Extract<Action, { type: 'timeout' }>;
type JudgeAction = Pick<Extract<Action, { type: 'judge' }>, 'at' | 'correct' | 'reason'>;
type ChooseOptionAction = Extract<Action, { type: 'chooseOption' }>;
type SubmitAnswerAction = Extract<Action, { type: 'submitAnswer' }>;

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
    answers: game.answers.length,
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
  if (!game || phase.kind === 'lobby') return { ok: false, result: fail('not_playing') };
  if (phase.kind !== 'question') return { ok: false, result: fail('wrong_phase') };
  return { ok: true, game, phase };
}

function currentQuestion(game: Game, phase: QuestionPhase): Question | undefined {
  return game.pack.rounds[game.roundIndex]?.themes[phase.themeIndex]?.questions[phase.questionIndex];
}

function zeroStats(state: State): Record<string, PlayerStats> {
  return Object.fromEntries(state.players.map((player) => [player.id, { correct: 0, wrong: 0 }]));
}

function startGame(state: State, action: StartGameAction): ReduceResult {
  if (state.phase.kind !== 'lobby') return fail('not_in_lobby');
  if (!state.pack) return fail('no_pack');
  const count = state.players.length;
  if (count === 0) return fail('no_players');
  const chooser = state.players[Math.min(count - 1, Math.floor(action.random * count))];
  const first = nextPlayableRound(action.pack, -1);
  const game: Game = {
    id: action.gameId ?? '',
    startedAt: action.at,
    pack: action.pack,
    media: action.media ?? {},
    roundIndex: Math.max(first, 0),
    played: [],
    chooserId: chooser?.id ?? null,
    stats: zeroStats(state),
    history: [],
    roundStartedAt: null,
    answers: [],
    ratings: {},
    hostRating: null,
  };
  return ok({
    ...state,
    players: state.players.map((player) => ({ ...player, score: 0 })),
    phase: { kind: first < 0 ? 'finished' : 'roundIntro' },
    game,
  });
}

/** Первый выбирающий нового раунда: случайный из игроков с наименьшим счётом. */
function lowestScorer(players: readonly Player[], random: number): string | null {
  const min = Math.min(...players.map((player) => player.score));
  const candidates = players.filter((player) => player.score === min);
  return candidates[Math.min(candidates.length - 1, Math.floor(random * candidates.length))]?.id ?? null;
}

/** Переход к следующему играбельному раунду (заставка или финал) либо к итогам. */
function advanceRound(state: State, game: Game, at: number, random: number): State {
  for (let index = game.roundIndex + 1; index < game.pack.rounds.length; index++) {
    const round = game.pack.rounds[index];
    if (!round || !round.themes.some(theme => theme.questions.length)) continue;
    const phase: Phase = round.kind === 'final' ? enterFinal(round, state.players, at) : { kind: 'roundIntro' };
    if (phase.kind === 'finished') continue;
    const chooserId = phase.kind === 'roundIntro' ? lowestScorer(state.players, random) : game.chooserId;
    return { ...state, phase, game: { ...game, roundIndex: index, played: [], roundStartedAt: null, chooserId } };
  }
  return { ...state, phase: { kind: 'finished' }, game };
}

function next(state: State, at: number, random: number): ReduceResult {
  const { game, phase } = state;
  if (!game || phase.kind === 'lobby') return fail('not_playing');
  if (phase.kind === 'roundIntro') return ok(withHistory(state, { ...game, roundStartedAt: at }, { kind: 'board' }));
  if (phase.kind === 'question' && (phase.step.kind === 'groupJudge' || phase.step.kind === 'groupReveal')) return revealGroup(state, game, phase);
  if (phase.kind !== 'question' || phase.step.kind !== 'reveal') return fail('wrong_phase');
  const played = [...game.played, cellKey(phase.themeIndex, phase.questionIndex)];
  const round = game.pack.rounds[game.roundIndex];
  const updated: Game = { ...game, played, history: pushHistory(state, game).history };
  const expired = roundEnd(state, game);
  if (round && played.length < totalQuestions(round) && (expired === null || at < expired)) return ok({ ...state, phase: { kind: 'board' }, game: updated });
  return ok(advanceRound(state, updated, at, random));
}

function pick(state: State, action: PickAction): ReduceResult {
  const { game, phase } = state;
  if (!game || phase.kind === 'lobby') return fail('not_playing');
  if (phase.kind !== 'board') return fail('wrong_phase');
  if (action.by !== undefined) {
    if (state.hostMode === 'human') return fail('wrong_phase');
    if (action.by !== game.chooserId) return fail('not_your_turn');
  }
  const question = game.pack.rounds[game.roundIndex]?.themes[action.themeIndex]?.questions[action.questionIndex];
  if (!question) return fail('question_not_found');
  if (game.played.includes(cellKey(action.themeIndex, action.questionIndex))) {
    return fail('question_played');
  }
  const solo = question.type === 'noRisk' && game.chooserId !== null
    ? { playerId: game.chooserId, win: 2 * question.price, lose: 0 }
    : null;
  const group = startGroup(state, question);
  return ok(
    withHistory(state, game, {
      kind: 'question',
      themeIndex: action.themeIndex,
      questionIndex: action.questionIndex,
      excluded: [],
      solo,
      group,
      results: [],
      frame: 0,
      shownAt: 0,
      step: solo
        ? { kind: 'answering', playerId: solo.playerId, startedAt: action.at, buzzes: [] }
        : group?.stakes ? { kind: 'groupStake', startedAt: action.at } : initialStep(state, question, game.chooserId ?? '', action.at),
    }),
  );
}

function buzz(state: State, action: BuzzAction): ReduceResult {
  const { phase } = state;
  if (phase.kind !== 'question') return fail('wrong_phase');
  const { playerId, at } = action;
  if (!state.players.some((player) => player.id === playerId)) return fail('player_not_found');
  if (phase.group) return fail('wrong_phase');
  if (phase.solo) return fail('single_answerer');
  const { step } = phase;
  switch (step.kind) {
    // фальстарт штрафует сам телефон (buzzer, «Фальстарт»): сервер нажатие во время чтения не учитывает
    case 'reading':
      return ok(state);
    case 'awaitReveal':
    case 'open': {
      if (step.kind === 'awaitReveal' && step.reason !== 'noBuzz') return fail('wrong_phase');
      const open: Extract<Step, { kind: 'open' }> = step.kind === 'open'
        ? step
        : { kind: 'open', openedAt: at, buzzes: [], buzzTimedOut: true };
      if (phase.excluded.includes(playerId) || open.buzzes.some((item) => item.playerId === playerId)) {
        return fail('cannot_buzz');
      }
      const end = buzzCountdownEnd(state, open);
      const buzzes = [...open.buzzes, { playerId, at }];
      const next: Step = end !== null && at >= end
        ? { ...open, buzzes, buzzTimedOut: true }
        : { ...open, buzzes };
      return ok({ ...state, phase: { ...phase, step: next } });
    }
    case 'answering': {
      if (phase.excluded.includes(playerId) || step.buzzes.some((item) => item.playerId === playerId)) {
        return fail('cannot_buzz');
      }
      const buzzes = [...step.buzzes, { playerId, at }];
      return ok({ ...state, phase: { ...phase, step: { ...step, buzzes } } });
    }
    case 'reveal':
    case 'secretGive':
    case 'secretPrice':
    case 'stake':
    case 'groupStake':
    case 'groupAnswer':
    case 'groupJudge':
    case 'groupReveal':
      return fail('wrong_phase');
  }
}

/** Вопрос прочитан: открываются кнопки, а в групповом вопросе — ответы. */
function openStep(phase: QuestionPhase, at: number): Step {
  return phase.group ? { kind: 'groupAnswer', startedAt: at } : { kind: 'open', openedAt: at, buzzes: [] };
}

/** Если срок не наступил или таймера нет — возвращает ту же ссылку на state. */
function timeout(state: State, action: TimeoutAction): ReduceResult {
  const { phase } = state;
  if (phase.kind === 'question' && phase.step.kind === 'reading') {
    const end = readingEnd(state, phase.step);
    if (end === null || action.at < end) return ok(state);
    const step: Step = phase.step.intro ? { kind: 'reading', startedAt: action.at } : openStep(phase, action.at);
    return ok({ ...state, phase: { ...phase, step } });
  }
  if (phase.kind !== 'question' || phase.step.kind !== 'open') return ok(state);
  const { step } = phase;
  const first = step.buzzes[0];
  if (!first) {
    const end = buzzCountdownEnd(state, step);
    if (end === null || action.at < end) return ok(state);
    return ok({ ...state, phase: { ...phase, step: { ...step, buzzTimedOut: true } } });
  }
  const windowEnd = first.at + BUZZ_WINDOW_MS;
  if (action.at < windowEnd) return ok(state);
  const candidates = step.buzzes.filter((item) => item.at <= windowEnd);
  const winner = candidates[Math.min(candidates.length - 1, Math.floor(action.random * candidates.length))] ?? first;
  const answering: Step = { kind: 'answering', playerId: winner.playerId, startedAt: action.at, buzzes: step.buzzes };
  return ok({ ...state, phase: { ...phase, step: answering } });
}

function chooseOption(state: State, { at, by, label }: ChooseOptionAction): ReduceResult {
  const q = questionOf(state);
  if (!q.ok) return q.result;
  const question = currentQuestion(q.game, q.phase);
  if (q.phase.step.kind !== 'answering' || !question?.options) return fail('wrong_phase');
  if (q.phase.step.playerId !== by) return fail('not_your_turn');
  const known = question.options.some((option) => option.label === label);
  if (!known || q.phase.results.some((result) => result.answer === label)) return fail('wrong_phase');
  return judge(state, { at, correct: checkAnswer(question, label, state.hostMode) === true }, label);
}

/** Письменный ответ нажавшего. Совпал с пакетом — вердикт сразу, иначе текст остаётся в шаге и ждёт решения. */
function submitAnswer(state: State, { at, by, text }: SubmitAnswerAction): ReduceResult {
  const q = questionOf(state);
  if (!q.ok) return q.result;
  const { game, phase } = q;
  const question = currentQuestion(game, phase);
  if (state.hostMode === 'human' || phase.step.kind !== 'answering' || phase.step.text !== undefined) return fail('wrong_phase');
  if (!question || question.options || text.length > FINAL_ANSWER_MAX_LENGTH) return fail('wrong_phase');
  if (phase.step.playerId !== by) return fail('not_your_turn');
  const answer = text.trim();
  const correct = checkAnswer(question, answer, state.hostMode);
  if (correct !== null) return judge(state, { at, correct }, answer);
  return ok({ ...state, phase: { ...phase, step: { ...phase.step, text: answer } } });
}

/** Модель не оценила ответ: дальше ход стоит, пока вердикт не вынесет человек. */
function judgeFailed(state: State, playerId: string): ReduceResult {
  const { phase } = state;
  if (!pendingAnswers(state).some((answer) => answer.playerId === playerId)) return fail('wrong_phase');
  const mark = <T extends FinalPhase | Group>(written: T): T => ({ ...written, judgeFailed: [...written.judgeFailed, playerId] });
  if (phase.kind === 'final') return ok({ ...state, phase: mark(phase) });
  if (phase.kind !== 'question') return fail('wrong_phase');
  if (phase.step.kind === 'answering') return ok({ ...state, phase: { ...phase, step: { ...phase.step, judgeFailed: true } } });
  return ok({ ...state, phase: { ...phase, group: phase.group && mark(phase.group) } });
}

/** Засчитывает один ответ: счёт, статистика, лог партии и итоги вопроса. */
function addResult({ players, game, phase }: { players: Player[]; game: Game; phase: QuestionPhase }, result: AnswerResult) {
  const { playerId, correct, delta, answer } = result;
  const question = currentQuestion(game, phase);
  const prev = game.stats[playerId] ?? { correct: 0, wrong: 0 };
  const key = correct ? 'correct' : 'wrong';
  const record = {
    playerId, round: game.roundIndex, theme: game.pack.rounds[game.roundIndex]?.themes[phase.themeIndex]?.name ?? '',
    price: question?.price ?? 0, correct, delta, cell: { theme: phase.themeIndex, question: phase.questionIndex },
    ...(answer !== undefined && { text: answerText(question, answer) }),
  };
  return {
    players: players.map((player) => (player.id === playerId ? { ...player, score: player.score + delta } : player)),
    game: { ...game, stats: { ...game.stats, [playerId]: { ...prev, [key]: prev[key] + 1 } }, answers: [...game.answers, record] },
    phase: { ...phase, results: [...phase.results, result] },
  };
}

function group(state: State, action: Extract<Action, { type: 'groupStake' | 'groupAnswer' | 'groupJudge' | 'timeout' }>): ReduceResult {
  const q = questionOf(state);
  if (!q.ok) return q.result;
  if (!q.phase.group) return fail('wrong_phase');
  const game = action.type === 'groupJudge' ? pushHistory(state, q.game) : q.game;
  return playGroup(state, q.phase, q.phase.group, game, currentQuestion(q.game, q.phase), action);
}

/** Раскрытие: без ставок — все сразу (±цена), со ставками — следующий (±ставка). После последнего — ответ и ход автору самого раннего верного. */
function revealGroup(state: State, game: Game, phase: QuestionPhase): ReduceResult {
  const written = phase.group;
  if (!written || !written.participants.every((id) => written.verdicts[id] !== undefined)) return fail('wrong_phase');
  const price = currentQuestion(game, phase)?.price ?? 0;
  let scored = { players: state.players, game: pushHistory(state, game), phase };
  const rest = written.participants.slice(phase.results.length);
  for (const playerId of written.stakes ? rest.slice(0, 1) : rest) {
    const amount = written.stakes?.[playerId] ?? price;
    const correct = written.verdicts[playerId] === true;
    // `|| 0`: при нуле иначе вышел бы -0
    scored = addResult(scored, { playerId, correct, delta: correct ? amount : -amount || 0, answer: written.answers[playerId] ?? '',
      ...(written.reasons[playerId] && { reason: written.reasons[playerId] }) });
  }
  if (scored.phase.results.length < written.participants.length) {
    return ok({ ...state, ...scored, phase: { ...scored.phase, step: { kind: 'groupReveal' } } });
  }
  return ok({ ...state, players: scored.players, phase: { ...scored.phase, step: { kind: 'reveal' } },
    game: { ...scored.game, chooserId: firstCorrect(written) ?? game.chooserId } });
}

/** Вердикт отвечающему: от ведущего или от системы. `answer` — метка выбранного варианта или письменный ответ. */
function judge(state: State, action: JudgeAction, sent?: string): ReduceResult {
  const q = questionOf(state);
  if (!q.ok) return q.result;
  const { game, phase } = q;
  if (phase.step.kind !== 'answering') return fail('wrong_phase');
  const who = phase.step.playerId;
  const answer = sent ?? phase.step.text;
  const question = currentQuestion(game, phase);
  const price = question?.price ?? 0;
  // `|| 0`: нулевой штраф (noRisk) иначе дал бы -0, который отличается от 0 при сравнении
  const delta = action.correct ? (phase.solo?.win ?? price) : -(phase.solo?.lose ?? price) || 0;
  const { players, game: base, phase: { results } } = addResult({ players: state.players, game: pushHistory(state, game), phase },
    { playerId: who, correct: action.correct, delta, ...(answer !== undefined && { answer }), ...(action.reason && { reason: action.reason }) });
  if (action.correct) {
    return ok({ ...state, players, phase: { ...phase, results, step: { kind: 'reveal' } }, game: { ...base, chooserId: who } });
  }
  if (phase.solo) {
    const step: Step = { kind: 'awaitReveal', reason: 'wrong' };
    return ok({ ...state, players, phase: { ...phase, results, step }, game: base });
  }
  const excluded = [...phase.excluded, who];
  const everyoneOut = players.every((player) => excluded.includes(player.id));
  const next = nextInQueue(state.settings, phase.step.buzzes, excluded);
  // остался один вариант — он правильный: следующий получил бы очки даром
  const chosen = results.filter((result) => result.answer !== undefined).length;
  const oneLeft = question?.options !== undefined && question.options.length - chosen <= 1;
  const step: Step = everyoneOut
    ? { kind: 'awaitReveal', reason: 'allWrong' }
    : oneLeft
      ? { kind: 'awaitReveal', reason: 'wrong' }
      : next
        ? { kind: 'answering', playerId: next, startedAt: action.at, buzzes: phase.step.buzzes }
        : { kind: 'open', openedAt: action.at, buzzes: [] };
  return ok({ ...state, players, phase: { ...phase, excluded, results, step }, game: base });
}

function undo(state: State, at: number): ReduceResult {
  const { game } = state;
  if (!game || state.phase.kind === 'lobby') return fail('not_playing');
  if (state.phase.kind === 'finished') return fail('wrong_phase');
  const snapshot = game.history[game.history.length - 1];
  if (!snapshot) return fail('nothing_to_undo');
  let phase = restartTurn(snapshot.phase, at);
  if (phase.kind === 'question' && phase.step.kind === 'open') {
    // иначе таймер сработал бы сразу: окно и тайм-аут считаются от новой точки отсчёта
    phase = { ...phase, step: { ...phase.step, openedAt: at, buzzes: [] } };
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
      // игрока могли удалить уже после снимка
      chooserId: state.players.some((player) => player.id === snapshot.chooserId) ? snapshot.chooserId : null,
      stats: snapshot.stats,
      answers: snapshot.answers === undefined ? game.answers : game.answers.slice(0, snapshot.answers),
      history: game.history.slice(0, -1),
    },
  });
}

/** В лобби — любого; в игре — только отключённого и не занятого в текущем шаге. Прошлые результаты остаются. */
function removePlayer(state: State, id: string): ReduceResult {
  const player = state.players.find((item) => item.id === id);
  if (!player) return fail('player_not_found');
  const players = state.players.filter((item) => item.id !== id);
  const attitudes = Object.fromEntries(Object.entries(state.attitudes).filter(([key]) => key !== id));
  const { game } = state;
  if (isLobby(state) || !game) return ok({ ...state, players, attitudes });
  if (player.connected) return fail('player_connected');
  if (isBusy(state, id)) return fail('player_busy');
  return ok({ ...state, players, attitudes, game: game.chooserId === id ? { ...game, chooserId: null } : game });
}

/** Игрок нужен текущему шагу: отвечает, в очереди на ответ, играет вопрос один или в группе, в торгах, в финале до раскрытия. */
function isBusy(state: State, id: string): boolean {
  const { phase } = state;
  if (phase.kind === 'final') {
    const index = phase.revealOrder.indexOf(id);
    return phase.participants.includes(id) && (index === -1 || index >= phase.revealed);
  }
  if (phase.kind !== 'question') return false;
  const { step } = phase;
  if (step.kind === 'reveal') return false;
  if (phase.solo?.playerId === id || phase.group?.participants.includes(id)) return true;
  switch (step.kind) {
    case 'open':
      return step.buzzes.some((buzz) => buzz.playerId === id);
    case 'answering':
      return step.playerId === id || (state.settings.answerOrder === 'queue'
        && step.buzzes.some((buzz) => buzz.playerId === id) && !phase.excluded.includes(id));
    case 'secretGive':
      return state.game?.chooserId === id;
    case 'secretPrice':
      return step.playerId === id;
    case 'stake':
      return step.order.includes(id) && !step.passed.includes(id);
    default:
      return false;
  }
}

function isLobby(state: State): boolean {
  return state.phase.kind === 'lobby';
}

function isKnownId(state: State, id: string): boolean {
  return state.players.some((player) => player.id === id);
}

function restartTurn(phase: Phase, at: number): Phase {
  if (phase.kind === 'final' && 'startedAt' in phase.step) return { ...phase, step: { ...phase.step, startedAt: at } };
  if (phase.kind === 'question' && phase.step.kind === 'stake') return { ...phase, step: { ...phase.step, turnStartedAt: at } };
  if (phase.kind === 'question' && (phase.step.kind === 'groupStake' || phase.step.kind === 'groupAnswer'))
    return { ...phase, step: { ...phase.step, startedAt: at } };
  // без `intro`: вопрос уже видели, второй раз его не прячем
  if (phase.kind === 'question' && phase.step.kind === 'reading') return { ...phase, step: { kind: 'reading', startedAt: at } };
  return phase;
}
