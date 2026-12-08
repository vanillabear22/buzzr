import { z } from 'zod';
import { ContentItem, type Question, type Round } from '../pack/index.ts';
import { ANSWER_TIME_MS, BUZZ_TIMEOUT_MS, FALSE_START_PENALTY_MS } from './config.ts';
import { PackRef, ParticipantId, Player, PlayerStats, RoomCode, Spectator, type Game, type State } from './state.ts';

/**
 * Представления состояния по ролям. Строятся только из полей State; токенов в State нет,
 * поэтому попасть в представление они не могут. Фильтрация скрытых данных (ответы, комментарий,
 * медиа для телефонов) делается здесь, на сервере, а не в UI.
 * `serverNow` — время сервера в момент построения: клиент считает по нему сдвиг часов для таймеров.
 */

/** Публичные данные игрока (то, что видят все). */
export const PlayerPublic = Player;
export type PlayerPublic = z.infer<typeof PlayerPublic>;

const StepKind = z.enum(['reading', 'open', 'answering', 'reveal']);
export type StepKind = z.infer<typeof StepKind>;

export const RoundView = z.object({ index: z.int().nonnegative(), name: z.string() });
export type RoundView = z.infer<typeof RoundView>;

export const BoardView = z.object({
  themes: z.array(
    z.object({
      name: z.string(),
      cells: z.array(z.object({ questionIndex: z.int().nonnegative(), price: z.int().nonnegative(), played: z.boolean() })),
    }),
  ),
});
export type BoardView = z.infer<typeof BoardView>;

/** Таймер для отображения: клиент рисует остаток от `startedAt + durationMs` по часам сервера. */
export const TimerView = z.object({ startedAt: z.number(), durationMs: z.number() });
export type TimerView = z.infer<typeof TimerView>;

/** `lagMs` — отставание от первого нажатия. */
export const BuzzView = z.object({ playerId: ParticipantId, lagMs: z.number().nonnegative() });
export type BuzzView = z.infer<typeof BuzzView>;

/** Элемент контента для общего экрана: медиа с `url` для загрузки. */
export const ScreenContentItem = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string(), placement: z.enum(['screen', 'replic']) }),
  z.object({
    kind: z.enum(['image', 'audio', 'video', 'html']),
    src: z.string(),
    url: z.string(),
    placement: z.enum(['screen', 'background']),
    durationSec: z.number().nonnegative().optional(),
    waitForFinish: z.boolean(),
  }),
]);
export type ScreenContentItem = z.infer<typeof ScreenContentItem>;

/** Элемент контента для зрителя: только текст. */
export const TextContentItem = z.object({
  kind: z.literal('text'),
  text: z.string(),
  placement: z.enum(['screen', 'replic']),
});
export type TextContentItem = z.infer<typeof TextContentItem>;

const GameBase = { round: RoundView, board: BoardView, chooserId: ParticipantId.nullable() };

const QuestionBase = {
  kind: z.literal('question'),
  ...GameBase,
  themeIndex: z.int().nonnegative(),
  questionIndex: z.int().nonnegative(),
  themeName: z.string(),
  price: z.int().nonnegative(),
  step: z.object({ kind: StepKind }),
  excluded: z.array(ParticipantId),
  timer: TimerView.nullable(),
  buzzes: z.array(BuzzView),
  answeringId: ParticipantId.nullable(),
  /** Игроки, нажавшие до открытия кнопок. */
  falseStarts: z.array(ParticipantId),
};

const LobbyPhase = z.object({ kind: z.literal('lobby') });
const RoundIntroPhase = z.object({ kind: z.literal('roundIntro'), ...GameBase });
const BoardPhase = z.object({ kind: z.literal('board'), ...GameBase });
const FinishedPhase = z.object({ kind: z.literal('finished'), stats: z.record(ParticipantId, PlayerStats) });

export const HostPhaseView = z.discriminatedUnion('kind', [
  LobbyPhase,
  RoundIntroPhase,
  BoardPhase,
  z.object({
    ...QuestionBase,
    type: z.string(),
    content: z.array(ContentItem),
    answers: z.array(z.string()),
    wrongAnswers: z.array(z.string()),
    answerContent: z.array(ContentItem),
    comment: z.string().optional(),
    sources: z.array(z.string()),
  }),
  FinishedPhase,
]);
export type HostPhaseView = z.infer<typeof HostPhaseView>;

export const ScreenPhaseView = z.discriminatedUnion('kind', [
  LobbyPhase,
  RoundIntroPhase,
  BoardPhase,
  z.object({
    ...QuestionBase,
    content: z.array(ScreenContentItem),
    /** Только на шаге reveal, иначе `null`. */
    answers: z.array(z.string()).nullable(),
    answerContent: z.array(ScreenContentItem).nullable(),
  }),
  FinishedPhase,
]);
export type ScreenPhaseView = z.infer<typeof ScreenPhaseView>;

export const SpectatorPhaseView = z.discriminatedUnion('kind', [
  LobbyPhase,
  RoundIntroPhase,
  BoardPhase,
  z.object({
    ...QuestionBase,
    content: z.array(TextContentItem),
    answers: z.array(z.string()).nullable(),
    answerContent: z.array(TextContentItem).nullable(),
  }),
  FinishedPhase,
]);
export type SpectatorPhaseView = z.infer<typeof SpectatorPhaseView>;

/** Что видит этот игрок на своей кнопке. */
export const ButtonState = z.enum(['closed', 'open', 'penalty', 'excluded', 'pressed', 'answering']);
export type ButtonState = z.infer<typeof ButtonState>;

export const PlayerPhaseView = z.discriminatedUnion('kind', [
  LobbyPhase,
  z.object({ kind: z.literal('roundIntro'), ...GameBase }),
  z.object({ kind: z.literal('board'), ...GameBase, myTurn: z.boolean() }),
  z.object({
    kind: z.literal('question'),
    round: RoundView,
    chooserId: ParticipantId.nullable(),
    themeIndex: z.int().nonnegative(),
    questionIndex: z.int().nonnegative(),
    themeName: z.string(),
    price: z.int().nonnegative(),
    step: z.object({ kind: StepKind }),
    excluded: z.array(ParticipantId),
    timer: TimerView.nullable(),
    buzzes: z.array(BuzzView),
    answeringId: ParticipantId.nullable(),
    /** Только текст вопроса, без медиа. */
    texts: z.array(z.string()),
    button: ButtonState,
    /** Только на шаге reveal, иначе `null`. */
    answers: z.array(z.string()).nullable(),
  }),
  FinishedPhase,
]);
export type PlayerPhaseView = z.infer<typeof PlayerPhaseView>;

const serverNow = z.number();

export const HostView = z.object({
  serverNow,
  code: RoomCode,
  players: z.array(PlayerPublic),
  spectators: z.array(Spectator),
  pack: PackRef.nullable(),
  phase: HostPhaseView,
  canUndo: z.boolean(),
});
export type HostView = z.infer<typeof HostView>;

export const ScreenView = z.object({
  serverNow,
  code: RoomCode,
  players: z.array(PlayerPublic),
  spectatorCount: z.number().int().nonnegative(),
  pack: PackRef.nullable(),
  phase: ScreenPhaseView,
});
export type ScreenView = z.infer<typeof ScreenView>;

/** Зритель видит то же, что общий экран, но без медиа. */
export const SpectatorView = z.object({
  serverNow,
  code: RoomCode,
  players: z.array(PlayerPublic),
  spectatorCount: z.number().int().nonnegative(),
  pack: PackRef.nullable(),
  phase: SpectatorPhaseView,
});
export type SpectatorView = z.infer<typeof SpectatorView>;

export const PlayerView = z.object({
  serverNow,
  code: RoomCode,
  me: PlayerPublic,
  players: z.array(PlayerPublic),
  pack: PackRef.nullable(),
  phase: PlayerPhaseView,
});
export type PlayerView = z.infer<typeof PlayerView>;

/** URL медиа для общего экрана: `/media/<packId>/<путь>`, сегменты пути кодируются отдельно. */
export function mediaUrl(packId: string, src: string): string {
  return `/media/${encodeURIComponent(packId)}/${src.split('/').map(encodeURIComponent).join('/')}`;
}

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

function requireGame(state: State): Game {
  if (!state.game) throw new Error('game is missing outside lobby');
  return state.game;
}

function currentRound(game: Game): Round {
  const round = game.pack.rounds[game.roundIndex];
  if (!round) throw new Error('round is missing');
  return round;
}

function gameBase(state: State) {
  const game = requireGame(state);
  const round = currentRound(game);
  return {
    round: { index: game.roundIndex, name: round.name },
    board: {
      themes: round.themes.map((theme, themeIndex) => ({
        name: theme.name,
        cells: theme.questions.map((question, questionIndex) => ({
          questionIndex,
          price: question.price,
          played: game.played.includes(`${themeIndex}:${questionIndex}`),
        })),
      })),
    },
    chooserId: game.chooserId,
  };
}

function finishedStats(state: State): Record<string, PlayerStats> {
  const game = requireGame(state);
  return Object.fromEntries(
    state.players.map((player) => {
      const stats = game.stats[player.id];
      return [player.id, { correct: stats?.correct ?? 0, wrong: stats?.wrong ?? 0 }];
    }),
  );
}

type QuestionPhase = Extract<State['phase'], { kind: 'question' }>;

function questionTimer(phase: QuestionPhase): TimerView | null {
  const { step } = phase;
  if (step.kind === 'open' && step.buzzes.length === 0) return { startedAt: step.openedAt, durationMs: BUZZ_TIMEOUT_MS };
  if (step.kind === 'answering') return { startedAt: step.startedAt, durationMs: ANSWER_TIME_MS };
  return null;
}

function questionBuzzes(phase: QuestionPhase): BuzzView[] {
  const { step } = phase;
  if (step.kind !== 'open' && step.kind !== 'answering') return [];
  const first = step.buzzes[0];
  if (!first) return [];
  return step.buzzes.map((buzz) => ({ playerId: buzz.playerId, lagMs: buzz.at - first.at }));
}

function questionFalseStarts(phase: QuestionPhase): string[] {
  const { step } = phase;
  return step.kind === 'reading' || step.kind === 'open' ? Object.keys(step.falseStarts) : [];
}

function questionOf(state: State, phase: QuestionPhase): { question: Question; themeName: string } {
  const theme = currentRound(requireGame(state)).themes[phase.themeIndex];
  const question = theme?.questions[phase.questionIndex];
  if (!theme || !question) throw new Error('question is missing');
  return { question, themeName: theme.name };
}

function questionBase(state: State, phase: QuestionPhase) {
  const { question, themeName } = questionOf(state, phase);
  return {
    kind: 'question' as const,
    ...gameBase(state),
    themeIndex: phase.themeIndex,
    questionIndex: phase.questionIndex,
    themeName,
    price: question.price,
    step: { kind: phase.step.kind },
    excluded: [...phase.excluded],
    timer: questionTimer(phase),
    buzzes: questionBuzzes(phase),
    answeringId: phase.step.kind === 'answering' ? phase.step.playerId : null,
    falseStarts: questionFalseStarts(phase),
  };
}

function hostPhase(state: State): HostPhaseView {
  const { phase } = state;
  switch (phase.kind) {
    case 'lobby':
      return { kind: 'lobby' };
    case 'roundIntro':
    case 'board':
      return { kind: phase.kind, ...gameBase(state) };
    case 'finished':
      return { kind: 'finished', stats: finishedStats(state) };
    case 'question': {
      const { question } = questionOf(state, phase);
      return {
        ...questionBase(state, phase),
        type: question.type,
        content: question.content.map((item) => ({ ...item })),
        answers: [...question.answers],
        wrongAnswers: [...question.wrongAnswers],
        answerContent: question.answerContent.map((item) => ({ ...item })),
        ...(question.comment !== undefined ? { comment: question.comment } : {}),
        sources: [...question.sources],
      };
    }
  }
}

function withUrl(packId: string, items: readonly ContentItem[]): ScreenContentItem[] {
  return items.map((item) => {
    if (item.kind === 'text') return { kind: 'text', text: item.text, placement: item.placement };
    return {
      kind: item.kind,
      src: item.src,
      url: mediaUrl(packId, item.src),
      placement: item.placement,
      waitForFinish: item.waitForFinish,
      ...(item.durationSec !== undefined ? { durationSec: item.durationSec } : {}),
    };
  });
}

function textOnly(items: readonly ContentItem[]): TextContentItem[] {
  return items.flatMap((item) => (item.kind === 'text' ? [{ kind: 'text' as const, text: item.text, placement: item.placement }] : []));
}

function texts(items: readonly ContentItem[]): string[] {
  return items.flatMap((item) => (item.kind === 'text' ? [item.text] : []));
}

function screenPhase(state: State): ScreenPhaseView {
  const { phase } = state;
  if (phase.kind !== 'question') return hostPhaseShared(state, phase);
  const { question } = questionOf(state, phase);
  const packId = state.pack?.id ?? '';
  const reveal = phase.step.kind === 'reveal';
  return {
    ...questionBase(state, phase),
    content: withUrl(packId, question.content),
    answers: reveal ? [...question.answers] : null,
    answerContent: reveal ? withUrl(packId, question.answerContent) : null,
  };
}

function spectatorPhase(state: State): SpectatorPhaseView {
  const { phase } = state;
  if (phase.kind !== 'question') return hostPhaseShared(state, phase);
  const { question } = questionOf(state, phase);
  const reveal = phase.step.kind === 'reveal';
  return {
    ...questionBase(state, phase),
    content: textOnly(question.content),
    answers: reveal ? [...question.answers] : null,
    answerContent: reveal ? textOnly(question.answerContent) : null,
  };
}

/** Фазы без вопроса: одинаковы у ведущего, экрана и зрителя. */
function hostPhaseShared(
  state: State,
  phase: Exclude<State['phase'], { kind: 'question' }>,
): Extract<HostPhaseView, { kind: 'lobby' | 'roundIntro' | 'board' | 'finished' }> {
  switch (phase.kind) {
    case 'lobby':
      return { kind: 'lobby' };
    case 'roundIntro':
    case 'board':
      return { kind: phase.kind, ...gameBase(state) };
    case 'finished':
      return { kind: 'finished', stats: finishedStats(state) };
  }
}

function playerButton(phase: QuestionPhase, playerId: string, now: number): ButtonState {
  const { step } = phase;
  switch (step.kind) {
    case 'reading':
      return playerId in step.falseStarts ? 'penalty' : 'closed';
    case 'open':
      if (phase.excluded.includes(playerId)) return 'excluded';
      if (step.buzzes.some((buzz) => buzz.playerId === playerId)) return 'pressed';
      if (playerId in step.falseStarts && now < step.openedAt + FALSE_START_PENALTY_MS) return 'penalty';
      return 'open';
    case 'answering':
      if (step.playerId === playerId) return 'answering';
      if (phase.excluded.includes(playerId)) return 'excluded';
      return step.buzzes.some((buzz) => buzz.playerId === playerId) ? 'pressed' : 'closed';
    case 'reveal':
      return phase.excluded.includes(playerId) ? 'excluded' : 'closed';
  }
}

function playerPhase(state: State, playerId: string, now: number): PlayerPhaseView {
  const { phase } = state;
  switch (phase.kind) {
    case 'lobby':
      return { kind: 'lobby' };
    case 'roundIntro':
      return { kind: 'roundIntro', ...gameBase(state) };
    case 'board':
      return { kind: 'board', ...gameBase(state), myTurn: requireGame(state).chooserId === playerId };
    case 'finished':
      return { kind: 'finished', stats: finishedStats(state) };
    case 'question': {
      const { question, themeName } = questionOf(state, phase);
      const base = gameBase(state);
      return {
        kind: 'question',
        round: base.round,
        chooserId: base.chooserId,
        themeIndex: phase.themeIndex,
        questionIndex: phase.questionIndex,
        themeName,
        price: question.price,
        step: { kind: phase.step.kind },
        excluded: [...phase.excluded],
        timer: questionTimer(phase),
        buzzes: questionBuzzes(phase),
        answeringId: phase.step.kind === 'answering' ? phase.step.playerId : null,
        texts: texts(question.content),
        button: playerButton(phase, playerId, now),
        answers: phase.step.kind === 'reveal' ? [...question.answers] : null,
      };
    }
  }
}

export function toHostView(state: State, now: number): HostView {
  return {
    serverNow: now,
    code: state.code,
    players: state.players.map(publicPlayer),
    spectators: state.spectators.map(publicSpectator),
    pack: packRef(state.pack),
    phase: hostPhase(state),
    canUndo: (state.game?.history.length ?? 0) > 0,
  };
}

export function toScreenView(state: State, now: number): ScreenView {
  return {
    serverNow: now,
    code: state.code,
    players: state.players.map(publicPlayer),
    spectatorCount: state.spectators.length,
    pack: packRef(state.pack),
    phase: screenPhase(state),
  };
}

export function toSpectatorView(state: State, now: number): SpectatorView {
  return {
    serverNow: now,
    code: state.code,
    players: state.players.map(publicPlayer),
    spectatorCount: state.spectators.length,
    pack: packRef(state.pack),
    phase: spectatorPhase(state),
  };
}

/** `null`, если игрока с таким id нет. */
export function toPlayerView(state: State, playerId: string, now: number): PlayerView | null {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) return null;
  return {
    serverNow: now,
    code: state.code,
    me: publicPlayer(me),
    players: state.players.map(publicPlayer),
    pack: packRef(state.pack),
    phase: playerPhase(state, playerId, now),
  };
}
