import { z } from 'zod';
import { finalTimer } from './final.ts';
import { secretPriceRange, secretTargets, stakeOptions } from './rules.ts';
import type { FinalPhase } from './state.ts';
import { roundEnd } from './timers.ts';
import { ContentItem, PriceRange, QuestionType, type Question, type Round } from '../pack/index.ts';
import { FALSE_START_PENALTY_MS } from './config.ts';
import { AwaitRevealReason, GameSettings, PackRef, ParticipantId, Player, PlayerStats, RoomCode, Spectator, type Game, type State } from './state.ts';

/**
 * Представления состояния по ролям. Строятся только из полей State; токенов в State нет,
 * поэтому попасть в представление они не могут. Фильтрация скрытых данных (ответы, комментарий,
 * медиа для телефонов) делается здесь, на сервере, а не в UI.
 * `serverNow` — время сервера в момент построения: клиент считает по нему сдвиг часов для таймеров.
 */

/** Публичные данные игрока (то, что видят все). */
export const PlayerPublic = Player;
export type PlayerPublic = z.infer<typeof PlayerPublic>;

const StepKind = z.enum(['reading', 'open', 'answering', 'awaitReveal', 'reveal', 'secretGive', 'secretPrice', 'stake']);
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

/** Элемент контента для зрителя: только текст. */
export const TextContentItem = z.object({
  kind: z.literal('text'),
  text: z.string(),
  placement: z.enum(['screen', 'replic']),
});
export type TextContentItem = z.infer<typeof TextContentItem>;

/** Элемент контента для общего экрана: медиа с `url` для загрузки. */
export const ScreenContentItem = z.discriminatedUnion('kind', [
  TextContentItem.extend({
    durationSec: z.number().nonnegative().optional(),
    waitForFinish: z.boolean().optional(),
  }),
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

/** Вопрос с одним отвечающим: выигрыш и штраф. */
export const SoloView = z.object({ playerId: ParticipantId, win: z.int().nonnegative(), lose: z.int().nonnegative() });
export type SoloView = z.infer<typeof SoloView>;

/** Итог одного ответа в вопросе (публичный): кто отвечал, верно ли, на сколько изменился счёт. */
export const AnswerResultView = z.object({ playerId: ParticipantId, correct: z.boolean(), delta: z.int() });
export type AnswerResultView = z.infer<typeof AnswerResultView>;

/**
 * «Кот в мешке» для всех ролей. `theme` и `price` равны `null`, пока скрыты от не-ведущих
 * (у `secret` — до передачи; у `secretPublicPrice` видны сразу). Иначе цена утекла бы до передачи,
 * поэтому диапазон доступных цен тоже nullable.
 * Номинал ячейки (`price` вопроса) публичен: он виден на табло.
 */
export const SecretView = z.object({
  targetId: ParticipantId.nullable(),
  theme: z.string().nullable(),
  price: z.int().nonnegative().nullable(),
  range: PriceRange.nullable(),
});
export type SecretView = z.infer<typeof SecretView>;

/** Аукцион: ставки открыты всем. */
export const AuctionView = z.object({
  order: z.array(ParticipantId),
  turnId: ParticipantId,
  turnStartedAt: z.number(),
  bid: z.object({ playerId: ParticipantId, amount: z.int().nonnegative(), allIn: z.boolean() }).nullable(),
  passed: z.array(ParticipantId),
});
export type AuctionView = z.infer<typeof AuctionView>;

/** Подсказки игроку, чьё действие сейчас нужно в вопросе. */
export const PlayerControls = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('none') }),
  z.object({ kind: z.literal('giveSecret'), targets: z.array(ParticipantId) }),
  z.object({ kind: z.literal('choosePrice'), range: PriceRange }),
  z.object({
    kind: z.literal('stake'),
    minRaise: z.int().nonnegative(),
    max: z.int().nonnegative(),
    canPass: z.boolean(),
    canAllIn: z.boolean(),
  }),
]);
export type PlayerControls = z.infer<typeof PlayerControls>;

const FinalStepKind = z.enum(['remove', 'stake', 'answer', 'judge', 'reveal']);
export type FinalStepKind = z.infer<typeof FinalStepKind>;

/** Раскрытый участник финала. */
export const FinalRevealedView = z.object({
  playerId: ParticipantId,
  answer: z.string(),
  stake: z.int().nonnegative(),
  correct: z.boolean(),
});
export type FinalRevealedView = z.infer<typeof FinalRevealedView>;

/** Всё, что видят все роли. Ставки и ответы нераскрытых участников сюда не входят. */
const FinalBase = {
  kind: z.literal('final'),
  round: RoundView,
  chooserId: ParticipantId.nullable(),
  themes: z.array(z.object({ index: z.int().nonnegative(), name: z.string(), removed: z.boolean() })),
  participants: z.array(ParticipantId),
  step: z.object({ kind: FinalStepKind }),
  /** Чей ход вычёркивать (шаг remove), иначе `null`. */
  removerId: ParticipantId.nullable(),
  timer: TimerView.nullable(),
  /** Кто уже сдал ставку/ответ (без значений). */
  submitted: z.object({ stakes: z.array(ParticipantId), answers: z.array(ParticipantId) }),
  /** Название оставшейся темы; `null`, пока идёт вычёркивание. */
  themeName: z.string().nullable(),
  /** Только уже раскрытые участники. */
  revealed: z.array(FinalRevealedView),
};

const GameBase = { round: RoundView, board: BoardView, chooserId: ParticipantId.nullable() };

const QuestionBase = {
  kind: z.literal('question'),
  ...GameBase,
  themeIndex: z.int().nonnegative(),
  questionIndex: z.int().nonnegative(),
  themeName: z.string(),
  price: z.int().nonnegative(),
  step: z.object({ kind: StepKind, reason: AwaitRevealReason.nullable() }),
  excluded: z.array(ParticipantId),
  timer: TimerView.nullable(),
  buzzes: z.array(BuzzView),
  answeringId: ParticipantId.nullable(),
  solo: SoloView.nullable(),
  /** Итоги ответов в этом вопросе по порядку. */
  results: z.array(AnswerResultView),
  /** Тип вопроса: открыт всем для подписи («Кот в мешке», «Аукцион», «Вопрос без риска»). */
  questionType: QuestionType,
  secret: SecretView.nullable(),
  auction: AuctionView.nullable(),
  /** Игроки, нажавшие до открытия кнопок. */
  falseStarts: z.array(ParticipantId),
};

const LobbyPhase = z.object({ kind: z.literal('lobby') });
const RoundIntroPhase = z.object({ kind: z.literal('roundIntro'), ...GameBase });
const BoardPhase = z.object({ kind: z.literal('board'), ...GameBase });
const FinalEntry = z.object({
  playerId: ParticipantId,
  stake: z.int().nonnegative().nullable(),
  answer: z.string().nullable(),
  verdict: z.boolean().nullable(),
});

const FinishedPhase = z.object({ kind: z.literal('finished'), stats: z.record(ParticipantId, PlayerStats) });

export const HostPhaseView = z.discriminatedUnion('kind', [
  LobbyPhase,
  RoundIntroPhase,
  BoardPhase,
  z.object({
    ...QuestionBase,
    controls: PlayerControls,
    type: z.string(),
    content: z.array(ContentItem),
    answers: z.array(z.string()),
    wrongAnswers: z.array(z.string()),
    answerContent: z.array(ContentItem),
    comment: z.string().optional(),
    sources: z.array(z.string()),
  }),
  z.object({
    ...FinalBase,
    content: z.array(ContentItem),
    answers: z.array(z.string()),
    answerContent: z.array(ContentItem),
    comment: z.string().optional(),
    /** Все ставки, ответы и вердикты (`null` — ещё не сдано/не проверено). */
    entries: z.array(FinalEntry),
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
  z.object({
    ...FinalBase,
    /** Пусто, пока тема не выбрана. */
    content: z.array(ScreenContentItem),
    /** Правильные ответы: только на шаге reveal, иначе `null`. */
    answers: z.array(z.string()).nullable(),
    /** Контент ответа на reveal; `null` сохраняет показ вопроса. */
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
  z.object({
    ...FinalBase,
    content: z.array(TextContentItem),
    answers: z.array(z.string()).nullable(),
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
    step: z.object({ kind: StepKind, reason: AwaitRevealReason.nullable() }),
    excluded: z.array(ParticipantId),
    timer: TimerView.nullable(),
    buzzes: z.array(BuzzView),
    answeringId: ParticipantId.nullable(),
    solo: SoloView.nullable(),
    results: z.array(AnswerResultView),
    questionType: QuestionType,
    secret: SecretView.nullable(),
    auction: AuctionView.nullable(),
    /** Что этот игрок может сделать сейчас (передать, выбрать цену, ставка). */
    controls: PlayerControls,
    /** Только текст вопроса, без медиа. */
    texts: z.array(z.string()),
    button: ButtonState,
    /** Только на шаге reveal, иначе `null`. */
    answers: z.array(z.string()).nullable(),
  }),
  z.object({
    ...FinalBase,
    /** Только текст вопроса, без медиа. */
    texts: z.array(z.string()),
    /** Правильные ответы: только на шаге reveal, иначе `null`. */
    answers: z.array(z.string()).nullable(),
    /** Только свои данные; чужие ставки и ответы не передаются. */
    me: z.object({
      participant: z.boolean(),
      stake: z.int().nonnegative().nullable(),
      answer: z.string().nullable(),
      maxStake: z.int().nonnegative(),
    }),
    /** Сейчас мой ход вычёркивать тему. */
    myTurn: z.boolean(),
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
  mediaContext: z.string().nullable(),
  canUndo: z.boolean(),
  settings: GameSettings,
  /** Время раунда: от `startedAt` на `durationMs`; `null`, если ограничения нет, раунд не начат или идёт финал. */
  roundTimer: TimerView.nullable(),
});
export type HostView = z.infer<typeof HostView>;

export const ScreenView = z.object({
  serverNow,
  code: RoomCode,
  players: z.array(PlayerPublic),
  showPlayerScores: z.boolean(),
  spectatorCount: z.number().int().nonnegative(),
  pack: PackRef.nullable(),
  phase: ScreenPhaseView,
  mediaContext: z.string().nullable(),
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
  showPlayerScores: z.boolean(),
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

/** Шаг вопроса для клиентов: вид и причина ожидания показа ответа (для статуса на экране). */
function questionStepView(step: QuestionPhase['step']): { kind: StepKind; reason: AwaitRevealReason | null } {
  return { kind: step.kind, reason: step.kind === 'awaitReveal' ? step.reason : null };
}

function questionTimer(phase: QuestionPhase, settings: State['settings']): TimerView | null {
  const { step } = phase;
  if (step.kind === 'open' && step.buzzes.length === 0) return { startedAt: step.openedAt, durationMs: settings.buzzSec * 1000 };
  if (step.kind === 'answering') return { startedAt: step.startedAt, durationMs: settings.answerSec * 1000 };
  if (step.kind === 'stake') return { startedAt: step.turnStartedAt, durationMs: settings.stakeSec * 1000 };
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

function controlsFor(state: State, phase: QuestionPhase, question: Question, id?: string): PlayerControls {
  const { step } = phase;
  const chooser = requireGame(state).chooserId;
  if (step.kind === 'secretGive' && (id === undefined || id === chooser))
    return { kind: 'giveSecret', targets: secretTargets(state.players, question, chooser) };
  if (step.kind === 'secretPrice' && (id === undefined || id === step.playerId))
    return { kind: 'choosePrice', range: secretPriceRange(question) };
  if (step.kind === 'stake' && (id === undefined || id === step.turnId)) {
    const score = state.players.find(p => p.id === step.turnId)?.score ?? 0;
    return { kind: 'stake', ...stakeOptions(score, step.bid, question.price) };
  }
  return { kind: 'none' };
}

function preparing(phase: QuestionPhase) {
  return ['secretGive', 'secretPrice', 'stake'].includes(phase.step.kind);
}

function questionShowsAnswer(phase: QuestionPhase, question: Question): boolean {
  return phase.step.kind === 'reveal' && question.type !== 'secretNoQuestion';
}

function finalQuestionVisible(phase: FinalPhase): boolean {
  return phase.step.kind !== 'remove' && phase.step.kind !== 'stake';
}

function finalAnswerContent(phase: FinalPhase, question: Question | undefined): readonly ContentItem[] | null {
  return phase.step.kind === 'reveal' && question?.answerContent.some(item => item.kind !== 'html')
    ? question.answerContent : null;
}

function questionBase(state: State, phase: QuestionPhase, host = false) {
  const { question, themeName } = questionOf(state, phase);
  const known = host || phase.step.kind !== 'secretGive' || question.type === 'secretPublicPrice';
  const range = known && question.type.startsWith('secret') ? secretPriceRange(question) : null;
  const secret: SecretView | null = question.type.startsWith('secret') ? {
    targetId: phase.solo?.playerId ?? (phase.step.kind === 'secretPrice' ? phase.step.playerId : null),
    theme: known ? question.theme ?? themeName : null,
    price: phase.solo?.win ?? (range && range.min === range.max ? range.min : null),
    range,
  } : null;
  const auction = phase.step.kind === 'stake' ? {
    order: phase.step.order, passed: phase.step.passed, bid: phase.step.bid, turnId: phase.step.turnId,
    turnStartedAt: phase.step.turnStartedAt,
  } : null;
  return {
    kind: 'question' as const,
    ...gameBase(state),
    themeIndex: phase.themeIndex,
    questionIndex: phase.questionIndex,
    themeName: secret?.theme ?? themeName,
    price: phase.solo?.win ?? question.price,
    step: questionStepView(phase.step),
    excluded: [...phase.excluded],
    timer: questionTimer(phase, state.settings),
    buzzes: questionBuzzes(phase),
    answeringId: phase.step.kind === 'answering' ? phase.step.playerId : null,
    falseStarts: questionFalseStarts(phase),
    solo: phase.solo && { ...phase.solo },
    results: phase.results.map(result => ({ ...result })),
    questionType: question.type,
    secret,
    auction,
  };
}

function finalData(state: State, phase: FinalPhase) {
  const game = requireGame(state);
  const round = currentRound(game);
  const theme = phase.themeIndex === null ? undefined : round.themes[phase.themeIndex];
  const question = theme?.questions[0];
  const base = {
    kind: 'final' as const, round: { index: game.roundIndex, name: round.name }, chooserId: null,
    themes: round.themes.flatMap((t, index) => t.questions.length ? [{ index, name: t.name, removed: phase.removed.includes(index) }] : []),
    participants: [...phase.participants], step: { kind: phase.step.kind },
    removerId: phase.step.kind === 'remove' ? phase.step.turnId : null,
    timer: finalTimer(phase, state.settings), themeName: theme?.name ?? null,
    submitted: { stakes: Object.keys(phase.stakes), answers: Object.keys(phase.answers) },
    revealed: phase.revealOrder.slice(0, phase.revealed).map(playerId => ({
      playerId, answer: phase.answers[playerId] ?? '', stake: phase.stakes[playerId] ?? 0, correct: phase.verdicts[playerId] === true,
    })),
  };
  return { base, question, content: finalQuestionVisible(phase) ? question?.content ?? [] : [],
    answers: phase.step.kind === 'reveal' ? question?.answers ?? [] : null };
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
    case 'final': {
      const { base, question } = finalData(state, phase);
      return { ...base, content: question?.content ?? [], answers: question?.answers ?? [], answerContent: question?.answerContent ?? [],
        ...(question?.comment ? { comment: question.comment } : {}),
        entries: phase.participants.map(playerId => ({ playerId, stake: phase.stakes[playerId] ?? null,
          answer: phase.answers[playerId] ?? null, verdict: phase.verdicts[playerId] ?? null })) };
    }
    case 'question': {
      const { question } = questionOf(state, phase);
      return {
        ...questionBase(state, phase, true),
        controls: controlsFor(state, phase, question),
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
    const duration = item.durationSec !== undefined ? { durationSec: item.durationSec } : {};
    if (item.kind === 'text') {
      return {
        kind: 'text',
        text: item.text,
        placement: item.placement,
        ...duration,
        ...(item.waitForFinish !== undefined ? { waitForFinish: item.waitForFinish } : {}),
      };
    }
    return {
      kind: item.kind,
      src: item.src,
      url: mediaUrl(packId, item.src),
      placement: item.placement,
      waitForFinish: item.waitForFinish,
      ...duration,
    };
  });
}

function textOnly(items: readonly ContentItem[]): TextContentItem[] {
  return items.flatMap((item) => (item.kind === 'text' ? [{ kind: 'text' as const, text: item.text, placement: item.placement }] : []));
}

function texts(items: readonly ContentItem[]): string[] {
  return items.flatMap((item) => (item.kind === 'text' ? [item.text] : []));
}

/** Телефоны и зрители не получают события о завершении локального воспроизведения на общем экране. */
function publicTextSource(items: readonly ContentItem[], reveal: boolean): readonly ContentItem[] {
  if (reveal) return items;
  const firstWait = items.findIndex((item) => item.kind !== 'html' && item.waitForFinish);
  return firstWait === -1 ? items : items.slice(0, firstWait + 1);
}

function screenPhase(state: State): ScreenPhaseView {
  const { phase } = state;
  if (phase.kind === 'final') {
    const { base, question, content, answers } = finalData(state, phase);
    const packId = state.pack?.id ?? '';
    const answerContent = finalAnswerContent(phase, question);
    return { ...base, content: withUrl(packId, content), answers,
      answerContent: answerContent === null ? null : withUrl(packId, answerContent) };
  }
  if (phase.kind !== 'question') return hostPhaseShared(state, phase);
  const { question } = questionOf(state, phase);
  const packId = state.pack?.id ?? '';
  const reveal = questionShowsAnswer(phase, question);
  return {
    ...questionBase(state, phase),
    content: preparing(phase) ? [] : withUrl(packId, question.content),
    answers: reveal ? [...question.answers] : null,
    answerContent: reveal ? withUrl(packId, question.answerContent) : null,
  };
}

/** Индексы команд воспроизведения указывают на элементы этой коллекции. */
export function screenMediaContent(phase: ScreenPhaseView): readonly ScreenContentItem[] {
  if (phase.kind === 'question' || phase.kind === 'final') return phase.answerContent ?? phase.content;
  return [];
}

export function screenMediaTarget(state: State): { context: string; content: readonly ContentItem[] } | null {
  const { phase, pack, game } = state;
  if (!pack || !game || (phase.kind !== 'question' && phase.kind !== 'final')) return null;
  if (phase.kind === 'question' ? preparing(phase) : !finalQuestionVisible(phase)) return null;
  if (phase.themeIndex === null) return null;

  const questionIndex = phase.kind === 'question' ? phase.questionIndex : 0;
  const question = currentRound(game).themes[phase.themeIndex]?.questions[questionIndex];
  if (!question) return null;

  const answer = phase.kind === 'question' ? questionShowsAnswer(phase, question) : finalAnswerContent(phase, question) !== null;
  const content = answer ? question.answerContent : question.content;
  if (!content.some(item => item.kind === 'audio' || item.kind === 'video')) return null;

  const section = answer ? 'answer' : 'question';
  return { context: `${state.code}:${phase.kind}:${game.roundIndex}:${phase.themeIndex}:${questionIndex}:${section}:${pack.id}`, content };
}

function spectatorPhase(state: State): SpectatorPhaseView {
  const { phase } = state;
  if (phase.kind === 'final') {
    const { base, content, answers } = finalData(state, phase);
    return { ...base, content: textOnly(publicTextSource(content, phase.step.kind === 'reveal')), answers };
  }
  if (phase.kind !== 'question') return hostPhaseShared(state, phase);
  const { question } = questionOf(state, phase);
  const reveal = phase.step.kind === 'reveal';
  return {
    ...questionBase(state, phase),
    content: preparing(phase) ? [] : textOnly(publicTextSource(question.content, reveal)),
    answers: reveal ? [...question.answers] : null,
    answerContent: reveal ? textOnly(question.answerContent) : null,
  };
}

/** Фазы без вопроса: одинаковы у ведущего, экрана и зрителя. */
function hostPhaseShared(
  state: State,
  phase: Exclude<State['phase'], { kind: 'question' | 'final' }>,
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
    case 'awaitReveal':
      return 'closed';
    case 'reveal':
      return phase.excluded.includes(playerId) ? 'excluded' : 'closed';
    case 'secretGive':
    case 'secretPrice':
    case 'stake':
      return 'closed'; // TODO(stage4-views)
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
    case 'final': {
      const { base, content, answers } = finalData(state, phase);
      return { ...base, texts: texts(publicTextSource(content, phase.step.kind === 'reveal')), answers, myTurn: base.removerId === playerId,
        me: { participant: phase.participants.includes(playerId), stake: phase.stakes[playerId] ?? null,
          answer: phase.answers[playerId] ?? null,
          maxStake: phase.stakeLimits[playerId] ?? Math.max(0, state.players.find(p => p.id === playerId)?.score ?? 0) } };
    }
    case 'question': {
      const { question } = questionOf(state, phase);
      const base = questionBase(state, phase);
      const reveal = phase.step.kind === 'reveal';
      return {
        kind: 'question',
        round: base.round,
        chooserId: base.chooserId,
        themeIndex: phase.themeIndex,
        questionIndex: phase.questionIndex,
        themeName: base.themeName,
        price: base.price,
        step: questionStepView(phase.step),
        excluded: [...phase.excluded],
        timer: questionTimer(phase, state.settings),
        buzzes: questionBuzzes(phase),
        answeringId: phase.step.kind === 'answering' ? phase.step.playerId : null,
        solo: phase.solo && { ...phase.solo },
        results: base.results,
        questionType: question.type,
        secret: base.secret,
        auction: base.auction,
        controls: controlsFor(state, phase, question, playerId),
        texts: preparing(phase) ? [] : texts(publicTextSource(question.content, reveal)),
        button: playerButton(phase, playerId, now),
        answers: reveal ? [...question.answers] : null,
      };
    }
  }
}

function hostRoundTimer(state: State): TimerView | null {
  const { game } = state;
  if (!game || game.roundStartedAt === null) return null;
  if (state.phase.kind !== 'board' && state.phase.kind !== 'question') return null;
  const end = roundEnd(state, game);
  return end === null ? null : { startedAt: game.roundStartedAt, durationMs: end - game.roundStartedAt };
}

export function toHostView(state: State, now: number): HostView {
  return {
    serverNow: now,
    code: state.code,
    players: state.players.map(publicPlayer),
    spectators: state.spectators.map(publicSpectator),
    pack: packRef(state.pack),
    phase: hostPhase(state),
    mediaContext: screenMediaTarget(state)?.context ?? null,
    canUndo: (state.game?.history.length ?? 0) > 0,
    settings: { ...state.settings },
    roundTimer: hostRoundTimer(state),
  };
}

export function toScreenView(state: State, now: number): ScreenView {
  return {
    serverNow: now,
    code: state.code,
    players: state.players.map(publicPlayer),
    showPlayerScores: state.settings.showPlayerScores,
    spectatorCount: state.spectators.length,
    pack: packRef(state.pack),
    phase: screenPhase(state),
    mediaContext: screenMediaTarget(state)?.context ?? null,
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
    showPlayerScores: state.settings.showPlayerScores,
    pack: packRef(state.pack),
    phase: playerPhase(state, playerId, now),
  };
}
