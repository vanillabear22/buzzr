import { z } from 'zod';
import { finalTimer } from './final.ts';
import { finalAnswerShown } from './show.ts';
import { autoTurnTimer, waitsForHost } from './auto-host.ts';
import { attitudeTo, canTalk, isUnwelcome, sayPauseMs } from './attitude.ts';
import { shownFrames } from './frames.ts';
import { answerText, contentHidden, nextInQueue, secretPriceRange, secretTargets, stakeOptions } from './rules.ts';
import type { FinalPhase, Group } from './state.ts';
import { questionTimer, roundEnd } from './timers.ts';
import { ContentItem, PriceRange, QuestionType, type Question, type Round } from '../pack/index.ts';
import { AnswerResult, AwaitRevealReason, GameSettings, HostMode, PackRef, ParticipantId, Player, PlayerStats, RoomCode, type Game, type State } from './state.ts';

/**
 * Представления состояния по ролям. Строятся только из полей State; токенов в State нет,
 * поэтому попасть в представление они не могут. Фильтрация скрытых данных (ответы, комментарий,
 * медиа для телефонов) делается здесь, на сервере, а не в UI.
 * `serverNow` — время сервера в момент построения: клиент считает по нему сдвиг часов для таймеров.
 */

/** Публичные данные игрока (то, что видят все). */
/** `score: null` — счёт скрыт от этой роли (`showPlayerScores = false`, answers-and-scoring У1). */
/** Игрок во view: без введённого имени, оно нужно только истории. */
const ViewPlayer = Player.omit({ enteredName: true });
type ViewPlayer = z.infer<typeof ViewPlayer>;
export const PlayerPublic = ViewPlayer.extend({ score: z.number().nullable() });
export type PlayerPublic = z.infer<typeof PlayerPublic>;

const StepKind = z.enum(['reading', 'open', 'answering', 'awaitReveal', 'reveal', 'secretGive', 'secretPrice', 'stake', 'groupStake', 'groupAnswer', 'groupJudge', 'groupReveal']);
export type StepKind = z.infer<typeof StepKind>;

const RoundView = z.object({ index: z.int().nonnegative(), name: z.string() });
type RoundView = z.infer<typeof RoundView>;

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
/** `pausedAt` — ведущий отключился, отсчёт стоит с этого момента (`null` — идёт). */
export const TimerView = z.object({ startedAt: z.number(), durationMs: z.number(), pausedAt: z.number().nullable() });
export type TimerView = z.infer<typeof TimerView>;

/** `lagMs` — отставание от первого нажатия. */
export const BuzzView = z.object({ playerId: ParticipantId, lagMs: z.number().nonnegative() });
export type BuzzView = z.infer<typeof BuzzView>;

/** Элемент контента с готовым `url` медиа: адрес роль получает только вместе с элементом (packs, У3). */
export const ScreenContentItem = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('text'),
    text: z.string(),
    placement: z.enum(['screen', 'replic']),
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
const SoloView = z.object({ playerId: ParticipantId, win: z.int().nonnegative(), lose: z.int().nonnegative() });
type SoloView = z.infer<typeof SoloView>;

export type AnswerResultView = z.infer<typeof AnswerResult>;

/** Вариант ответа для ведущего и экрана; `correct` — у правильного, когда роли уже можно его знать. */
const OptionView = z.object({ label: z.string(), item: ScreenContentItem, correct: z.literal(true).optional() });
export type OptionView = z.infer<typeof OptionView>;

/** Вариант для телефона отвечающего: у изображения текста нет, картинка на общем экране. */
const PhoneOption = z.object({ label: z.string(), text: z.string().nullable() });
export type PhoneOption = z.infer<typeof PhoneOption>;

/**
 * «Кот в мешке» для всех ролей. `theme` и `price` равны `null`, пока скрыты от не-ведущих
 * (у `secret` — до передачи; у `secretPublicPrice` видны сразу). Иначе цена утекла бы до передачи,
 * поэтому диапазон доступных цен тоже nullable.
 * Номинал ячейки (`price` вопроса) публичен: он виден на табло.
 */
const SecretView = z.object({
  targetId: ParticipantId.nullable(),
  theme: z.string().nullable(),
  price: z.int().nonnegative().nullable(),
  range: PriceRange.nullable(),
});
type SecretView = z.infer<typeof SecretView>;

/** Аукцион: ставки открыты всем. */
const AuctionView = z.object({
  order: z.array(ParticipantId),
  turnId: ParticipantId,
  turnStartedAt: z.number(),
  bid: z.object({ playerId: ParticipantId, amount: z.int().nonnegative(), allIn: z.boolean() }).nullable(),
  passed: z.array(ParticipantId),
});
type AuctionView = z.infer<typeof AuctionView>;

/** Подсказки игроку, чьё действие сейчас нужно в вопросе. */
const PlayerControls = z.discriminatedUnion('kind', [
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
  z.object({ kind: z.literal('chooseOption'), options: z.array(PhoneOption) }),
  /** Письменный ответ нажавшего при автоведущем. */
  z.object({ kind: z.literal('submitAnswer') }),
  /** Тайная ставка в вопросе `stakeAll`. */
  z.object({ kind: z.literal('groupStake'), min: z.int().nonnegative(), max: z.number().nonnegative() }),
  /** Письменный ответ в групповом вопросе; `options` пусто — текстом. */
  z.object({ kind: z.literal('groupAnswer'), options: z.array(PhoneOption) }),
]);
type PlayerControls = z.infer<typeof PlayerControls>;

const FinalStepKind = z.enum(['remove', 'stake', 'answer', 'judge', 'reveal']);
export type FinalStepKind = z.infer<typeof FinalStepKind>;

/** Раскрытый участник финала. */
const FinalRevealedView = z.object({
  playerId: ParticipantId,
  answer: z.string(),
  stake: z.int().nonnegative(),
  correct: z.boolean(),
});
type FinalRevealedView = z.infer<typeof FinalRevealedView>;

/** Модель не смогла оценить письменный ответ: игра стоит, пока человек не вынесет вердикт с пульта. */
const WaitsForHost = z.boolean();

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
  waitsForHost: WaitsForHost,
};

/** Групповой вопрос для всех ролей: кто играет и кто сдал ответ, без самих ответов. */
const GroupView = z.object({
  participants: z.array(ParticipantId),
  submitted: z.array(ParticipantId),
  /** Кто поставил, без сумм; `null` — играют без ставок. */
  staked: z.array(ParticipantId).nullable(),
});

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
  results: z.array(AnswerResult),
  /** Тип вопроса: открыт всем для подписи («Кот в мешке», «Аукцион», «Вопрос без риска»). */
  questionType: QuestionType,
  secret: SecretView.nullable(),
  auction: AuctionView.nullable(),
  group: GroupView.nullable(),
  /** Письменный ответ отвечающего, пока по нему нет вердикта. */
  answerText: z.string().nullable(),
  waitsForHost: WaitsForHost,
};

/** Элементы `content` с `start` до `end` сейчас на экране; `null` — кадров нет, порядок ведёт сам экран. */
const Frames = z.object({ start: z.int().nonnegative(), end: z.int().nonnegative() }).nullable();

const LobbyPhase = z.object({ kind: z.literal('lobby') });
const RoundIntroPhase = z.object({ kind: z.literal('roundIntro'), ...GameBase });
/** `timer` — время хода выбирающего, только при автоведущем. */
const BoardBase = { kind: z.literal('board'), ...GameBase, timer: TimerView.nullable() };
const BoardPhase = z.object(BoardBase);
const FinalEntry = z.object({
  playerId: ParticipantId,
  /** Предел ставки, зафиксированный до правок счёта; `null` — вопрос без ставок. */
  limit: z.int().nullable(),
  stake: z.int().nonnegative().nullable(),
  answer: z.string().nullable(),
  verdict: z.boolean().nullable(),
  /** Почему модель вынесла такой вердикт. */
  reason: z.string().optional(),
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
    content: z.array(ScreenContentItem),
    frames: Frames,
    options: z.array(OptionView),
    answers: z.array(z.string()),
    wrongAnswers: z.array(z.string()),
    answerContent: z.array(ScreenContentItem),
    comment: z.string().optional(),
    sources: z.array(z.string()),
    /** Ставки (`null` — нет), ответы и вердикты группового вопроса; в остальных пусто. */
    entries: z.array(FinalEntry),
  }),
  z.object({
    ...FinalBase,
    content: z.array(ScreenContentItem),
    options: z.array(OptionView),
    answers: z.array(z.string()),
    answerContent: z.array(ScreenContentItem),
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
    /** Отсчёт закончился до первого нажатия. Сигнал играет на переходе к этому состоянию. */
    buzzTimedOut: z.literal(true).optional(),
    /** Кто ответит, если текущий ошибётся; `null` — не режим очереди или больше никто не нажал. */
    nextId: ParticipantId.nullable(),
    content: z.array(ScreenContentItem),
    frames: Frames,
    /** Варианты ответа — вместе с контентом; пусто — их нет или они ещё скрыты. */
    options: z.array(OptionView),
    /** Только на шаге reveal, иначе `null`. */
    answers: z.array(z.string()).nullable(),
    answerContent: z.array(ScreenContentItem).nullable(),
  }),
  z.object({
    ...FinalBase,
    /** Пусто, пока тема не выбрана. */
    content: z.array(ScreenContentItem),
    options: z.array(OptionView),
    /** Правильные ответы: только на шаге reveal, иначе `null`. */
    answers: z.array(z.string()).nullable(),
    /** Контент ответа на reveal; `null` сохраняет показ вопроса. */
    answerContent: z.array(ScreenContentItem).nullable(),
  }),
  FinishedPhase,
]);
export type ScreenPhaseView = z.infer<typeof ScreenPhaseView>;

/** Что видит этот игрок на своей кнопке. */
export const ButtonState = z.enum(['closed', 'open', 'excluded', 'pressed', 'answering']);
export type ButtonState = z.infer<typeof ButtonState>;

export const PlayerPhaseView = z.discriminatedUnion('kind', [
  LobbyPhase,
  z.object({ kind: z.literal('roundIntro'), ...GameBase }),
  z.object({ ...BoardBase, myTurn: z.boolean() }),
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
    results: z.array(AnswerResult),
    questionType: QuestionType,
    secret: SecretView.nullable(),
    auction: AuctionView.nullable(),
    group: GroupView.nullable(),
    answerText: z.string().nullable(),
    waitsForHost: WaitsForHost,
    /** Своя ставка (`null` — её нет) и ответ в групповом вопросе (`answerText` — для показа); `null` — не участвует. */
    me: z.object({ stake: z.int().nonnegative().nullable(), answer: z.string().nullable(), answerText: z.string().nullable() }).nullable(),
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
    /** Варианты участнику на шаге ответов; пусто — отвечают текстом или не время. */
    options: z.array(PhoneOption),
    /** Только свои данные; чужие ставки и ответы не передаются. */
    me: z.object({
      participant: z.boolean(),
      stake: z.int().nonnegative().nullable(),
      /** Что отправлено: текст или метка варианта. */
      answer: z.string().nullable(),
      /** То же для показа: вариант — с текстом. */
      answerText: z.string().nullable(),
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
  players: z.array(ViewPlayer),
  pack: PackRef.nullable(),
  phase: HostPhaseView,
  mediaContext: z.string().nullable(),
  canUndo: z.boolean(),
  hostMode: HostMode,
  /** Настройки текущего режима. */
  settings: GameSettings,
  /** Время раунда: от `startedAt` на `durationMs`; `null`, если ограничения нет, раунд не начат или идёт финал. */
  roundTimer: TimerView.nullable(),
  /** Ведущий на месте; `false` — игра на паузе (connection, «Отключение ведущего»). */
  hostConnected: z.boolean(),
  /** Запросы «Это я» на место отключённого игрока (connection, З5): соединения, а не игра — их держит сервер. */
  claims: z.array(z.object({ id: z.string(), playerId: ParticipantId })),
  /** Оценка пакета в итогах законченной партии; `null` — оценивать нельзя. */
  rating: z.object({ mine: z.int().nullable(), count: z.int().nonnegative(), average: z.number().nullable() }).nullable(),
});
export type HostView = z.infer<typeof HostView>;

export const ScreenView = z.object({
  serverNow,
  code: RoomCode,
  players: z.array(PlayerPublic),
  showPlayerScores: z.boolean(),
  showScreenParticipants: z.boolean(),
  pack: PackRef.nullable(),
  hostMode: HostMode,
  phase: ScreenPhaseView,
  mediaContext: z.string().nullable(),
  /** Ведущий на месте; `false` — игра на паузе (connection, «Отключение ведущего»). */
  hostConnected: z.boolean(),
});
export type ScreenView = z.infer<typeof ScreenView>;

export const PlayerView = z.object({
  serverNow,
  code: RoomCode,
  me: ViewPlayer,
  players: z.array(PlayerPublic),
  showPlayerScores: z.boolean(),
  pack: PackRef.nullable(),
  hostMode: HostMode,
  phase: PlayerPhaseView,
  /** Ведущий на месте; `false` — игра на паузе (connection, «Отключение ведущего»). */
  hostConnected: z.boolean(),
  /** Сообщение ИИ-ведущему: пауза после прошлого (`null` — не писал) и не хочет ли он слушать; `null` — говорить не с кем. */
  say: z.object({ pause: TimerView.nullable(), unwelcome: z.boolean() }).nullable(),
  /** Своя оценка пакета в итогах законченной партии; `null` — оценивать нельзя. Чужие голоса не видны. */
  rating: z.object({ mine: z.int().nullable() }).nullable(),
});
export type PlayerView = z.infer<typeof PlayerView>;

/** URL медиа: `/media/<packId>/<случайное имя файла>` (packs, «Раздача медиа»). */
export function mediaUrl(packId: string, name: string): string {
  return `/media/${encodeURIComponent(packId)}/${encodeURIComponent(name)}`;
}

/** Поля копируются явно (не spread): лишнее, что попало бы в State, в представление не уйдёт. */
function publicPlayer(player: Player): ViewPlayer {
  return { id: player.id, name: player.name, color: player.color, score: player.score, connected: player.connected };
}

function maskedPlayer(player: Player, showScore: boolean): PlayerPublic {
  return { ...publicPlayer(player), score: showScore ? player.score : null };
}

/** Счёт виден всем, если табло его показывает или игра закончена (итоги). */
function scoresPublic(state: State): boolean {
  return state.settings.showPlayerScores || state.phase.kind === 'finished';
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
  if (step.kind === 'awaitReveal' && step.reason === 'noBuzz') return { kind: 'open', reason: null };
  return { kind: step.kind, reason: step.kind === 'awaitReveal' ? step.reason : null };
}

/** Таймер для представления: на паузе (ведущий отключился) отсчёт стоит с `pausedAt`. */
function timerView(timer: { startedAt: number; durationMs: number } | null, state: State): TimerView | null {
  return timer && { ...timer, pausedAt: state.pausedAt };
}

function questionBuzzes(phase: QuestionPhase): BuzzView[] {
  const { step } = phase;
  if (step.kind !== 'open' && step.kind !== 'answering') return [];
  const first = step.buzzes[0];
  if (!first) return [];
  return step.buzzes.map((buzz) => ({ playerId: buzz.playerId, lagMs: buzz.at - first.at }));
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
  // только самому отвечающему: ведущий за него не выбирает, а выносит вердикт
  if (step.kind === 'answering' && question.options && id === step.playerId)
    return { kind: 'chooseOption', options: phoneOptions(question) };
  if (step.kind === 'answering' && state.hostMode === 'auto' && id === step.playerId && step.text === undefined)
    return { kind: 'submitAnswer' };
  if (step.kind === 'groupStake' && id !== undefined && phase.group?.participants.includes(id))
    return { kind: 'groupStake', min: question.price, max: phase.group.stakeLimits[id] ?? question.price };
  if (step.kind === 'groupAnswer' && id !== undefined && phase.group?.participants.includes(id))
    return { kind: 'groupAnswer', options: phoneOptions(question) };
  return { kind: 'none' };
}

function phoneOptions(question: Question): PhoneOption[] {
  return (question.options ?? []).map(({ label, item }) => ({ label, text: item.kind === 'text' ? item.text : null }));
}

function optionViews(state: State, question: Question | undefined, showCorrect: boolean): OptionView[] {
  return (question?.options ?? []).map(({ label, item }) => ({
    label,
    item: withUrl(state, item),
    ...(showCorrect && label === question?.answers[0] && { correct: true }),
  }));
}

/** Правильные ответы строками: вариант — с текстом. */
function answerTexts(question: Question | undefined): string[] {
  return (question?.answers ?? []).map((answer) => answerText(question, answer));
}

/** До передачи «кот без вопроса» выглядит обычным котом: иначе все знают, что очки бесплатные. */
function publicType(phase: QuestionPhase, question: Question): Question['type'] {
  const giving = phase.step.kind === 'secretGive' || phase.step.kind === 'secretPrice';
  return giving && question.type === 'secretNoQuestion' ? 'secret' : question.type;
}

function questionShowsAnswer(phase: QuestionPhase, question: Question): boolean {
  return phase.step.kind === 'reveal' && question.type !== 'secretNoQuestion';
}

function finalQuestionVisible(phase: FinalPhase): boolean {
  return phase.step.kind !== 'remove' && phase.step.kind !== 'stake';
}

function finalAnswerContent(phase: FinalPhase, question: Question | undefined): readonly ContentItem[] | null {
  return finalAnswerShown(phase) && question?.answerContent.some(item => item.kind !== 'html')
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
    timer: timerView(sentAnswer(phase) === null ? questionTimer(state, phase.step) ?? autoTurnTimer(state) : null, state),
    buzzes: questionBuzzes(phase),
    answeringId: phase.step.kind === 'answering' ? phase.step.playerId : null,
    solo: phase.solo && { ...phase.solo },
    // причина вердикта до показа выдала бы ответ
    results: phase.results.map(({ reason, ...result }) => (host && reason ? { ...result, reason } : result)),
    questionType: host ? question.type : publicType(phase, question),
    secret,
    auction,
    group: phase.group && { participants: [...phase.group.participants], submitted: Object.keys(phase.group.answers),
      staked: phase.group.stakes && Object.keys(phase.group.stakes) },
    answerText: sentAnswer(phase),
    waitsForHost: waitsForHost(state),
  };
}

function sentAnswer({ step }: QuestionPhase): string | null {
  return step.kind === 'answering' ? step.text ?? null : null;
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
    timer: timerView(finalTimer(phase, state.settings), state), themeName: theme?.name ?? null,
    submitted: { stakes: Object.keys(phase.stakes), answers: Object.keys(phase.answers) },
    revealed: phase.revealOrder.slice(0, phase.revealed).map(playerId => ({
      playerId, answer: answerText(question, phase.answers[playerId] ?? ''), stake: phase.stakes[playerId] ?? 0, correct: phase.verdicts[playerId] === true,
    })),
    waitsForHost: waitsForHost(state),
  };
  return { base, question, content: finalQuestionVisible(phase) ? question?.content ?? [] : [],
    answers: finalAnswerShown(phase) ? answerTexts(question) : null };
}

function hostPhase(state: State): HostPhaseView {
  const { phase } = state;
  switch (phase.kind) {
    case 'final': {
      const { base, question } = finalData(state, phase);
      return { ...base, content: withUrls(state, question?.content ?? []), options: optionViews(state, question, true), answers: answerTexts(question),
        answerContent: withUrls(state, question?.answerContent ?? []),
        ...(question?.comment ? { comment: question.comment } : {}),
        entries: phase.participants.map(playerId => ({ playerId, limit: phase.stakeLimits[playerId] ?? null, stake: phase.stakes[playerId] ?? null,
          answer: writtenAnswer(phase, question, playerId), verdict: phase.verdicts[playerId] ?? null, ...reasonOf(phase, playerId) })) };
    }
    case 'question': {
      const { question } = questionOf(state, phase);
      return {
        ...questionBase(state, phase, true),
        controls: controlsFor(state, phase, question),
        type: question.type,
        content: withUrls(state, question.content),
        frames: shownFrames(phase, question),
        options: optionViews(state, question, true),
        answers: answerTexts(question),
        wrongAnswers: [...question.wrongAnswers],
        answerContent: withUrls(state, question.answerContent),
        ...(question.comment !== undefined ? { comment: question.comment } : {}),
        sources: [...question.sources],
        entries: (phase.group?.participants ?? []).map((playerId) => ({ playerId, limit: phase.group?.stakeLimits[playerId] ?? null, stake: phase.group?.stakes?.[playerId] ?? null,
          answer: writtenAnswer(phase.group, question, playerId), verdict: phase.group?.verdicts[playerId] ?? null, ...reasonOf(phase.group, playerId) })),
      };
    }
    default:
      return hostPhaseShared(state, phase);
  }
}

function reasonOf(written: Pick<Group, 'reasons'> | null, playerId: string): { reason?: string } {
  const reason = written?.reasons[playerId];
  return reason ? { reason } : {};
}

/** Ответ участника для показа; `null` — ещё не сдан. */
function writtenAnswer(written: Pick<Group, 'answers'> | null, question: Question | undefined, playerId: string): string | null {
  const answer = written?.answers[playerId];
  return answer === undefined ? null : answerText(question, answer);
}

function withUrls(state: State, items: readonly ContentItem[]): ScreenContentItem[] {
  return items.map((item) => withUrl(state, item));
}

function withUrl(state: State, item: ContentItem): ScreenContentItem {
  const names = state.game?.media ?? {};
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
    // нет имени в media.json — пустой адрес: элемент покажется как недоступное медиа
    url: Object.hasOwn(names, item.src) ? mediaUrl(state.pack?.id ?? '', names[item.src] ?? '') : '',
    placement: item.placement,
    waitForFinish: item.waitForFinish,
    ...duration,
  };
}

function texts(items: readonly ContentItem[]): string[] {
  return items.flatMap((item) => (item.kind === 'text' ? [item.text] : []));
}

/**
 * Срез текста до первого медиа, которое нужно досмотреть, — только на чтении: телефоны не знают, когда экран
 * доиграл медиа. После чтения экран уже показал всё, и игрок видит весь текст.
 */
function publicTextSource(items: readonly ContentItem[], reading: boolean): readonly ContentItem[] {
  if (!reading) return items;
  const firstWait = items.findIndex((item) => item.kind !== 'html' && item.kind !== 'text' && item.waitForFinish);
  return firstWait === -1 ? items : items.slice(0, firstWait + 1);
}

function screenPhase(state: State): ScreenPhaseView {
  const { phase } = state;
  if (phase.kind === 'final') {
    const { base, question, content, answers } = finalData(state, phase);
    const answerContent = finalAnswerContent(phase, question);
    return { ...base, content: withUrls(state, content), answers,
      options: finalQuestionVisible(phase) ? optionViews(state, question, finalAnswerShown(phase)) : [],
      answerContent: answerContent === null ? null : withUrls(state, answerContent) };
  }
  if (phase.kind !== 'question') return hostPhaseShared(state, phase);
  const { question } = questionOf(state, phase);
  const reveal = questionShowsAnswer(phase, question);
  const { step } = phase;
  const buzzTimedOut = step.kind === 'open' ? step.buzzTimedOut : step.kind === 'awaitReveal' && step.reason === 'noBuzz';
  return {
    ...questionBase(state, phase),
    ...(buzzTimedOut && { buzzTimedOut: true }),
    nextId: step.kind === 'answering' ? nextInQueue(state.settings, step.buzzes, [...phase.excluded, step.playerId]) : null,
    content: contentHidden(phase, question) ? [] : withUrls(state, question.content),
    frames: shownFrames(phase, question),
    options: contentHidden(phase, question) ? [] : optionViews(state, question, reveal),
    answers: reveal ? answerTexts(question) : null,
    answerContent: reveal ? withUrls(state, question.answerContent) : null,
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
  if (phase.kind === 'final' && !finalQuestionVisible(phase)) return null;
  if (phase.themeIndex === null) return null;

  const questionIndex = phase.kind === 'question' ? phase.questionIndex : 0;
  const question = currentRound(game).themes[phase.themeIndex]?.questions[questionIndex];
  if (!question || (phase.kind === 'question' && contentHidden(phase, question))) return null;

  const answer = phase.kind === 'question' ? questionShowsAnswer(phase, question) : finalAnswerContent(phase, question) !== null;
  const content = answer ? question.answerContent : question.content;
  if (!content.some(item => item.kind === 'audio' || item.kind === 'video')) return null;

  const section = answer ? 'answer' : 'question';
  return { context: `${state.code}:${phase.kind}:${game.roundIndex}:${phase.themeIndex}:${questionIndex}:${section}:${pack.id}`, content };
}

/** Фазы без вопроса: одинаковы у ведущего и экрана. */
function hostPhaseShared(
  state: State,
  phase: Exclude<State['phase'], { kind: 'question' | 'final' }>,
): Extract<HostPhaseView, { kind: 'lobby' | 'roundIntro' | 'board' | 'finished' }> {
  switch (phase.kind) {
    case 'lobby':
      return { kind: 'lobby' };
    case 'roundIntro':
      return { kind: 'roundIntro', ...gameBase(state) };
    case 'board':
      return { kind: 'board', ...gameBase(state), timer: timerView(autoTurnTimer(state), state) };
    case 'finished':
      return { kind: 'finished', stats: finishedStats(state) };
  }
}

function playerButton(phase: QuestionPhase, playerId: string): ButtonState {
  const { step } = phase;
  switch (step.kind) {
    case 'reading':
      return 'closed';
    case 'open':
      if (phase.excluded.includes(playerId)) return 'excluded';
      if (step.buzzes.some((buzz) => buzz.playerId === playerId)) return 'pressed';
      return 'open';
    case 'answering':
      if (step.playerId === playerId) return 'answering';
      if (phase.excluded.includes(playerId)) return 'excluded';
      return step.buzzes.some((buzz) => buzz.playerId === playerId) ? 'pressed' : 'closed';
    case 'awaitReveal':
      if (step.reason === 'noBuzz') return phase.excluded.includes(playerId) ? 'excluded' : 'open';
      return 'closed';
    case 'reveal':
      return phase.excluded.includes(playerId) ? 'excluded' : 'closed';
    case 'secretGive':
    case 'secretPrice':
    case 'stake':
    case 'groupStake':
    case 'groupAnswer':
    case 'groupJudge':
    case 'groupReveal':
      return 'closed';
  }
}

function playerPhase(state: State, playerId: string): PlayerPhaseView {
  const { phase } = state;
  switch (phase.kind) {
    case 'lobby':
      return { kind: 'lobby' };
    case 'roundIntro':
      return { kind: 'roundIntro', ...gameBase(state) };
    case 'board':
      return { kind: 'board', ...gameBase(state), timer: timerView(autoTurnTimer(state), state), myTurn: requireGame(state).chooserId === playerId };
    case 'finished':
      return { kind: 'finished', stats: finishedStats(state) };
    case 'final': {
      const { base, question, content, answers } = finalData(state, phase);
      const participant = phase.participants.includes(playerId);
      return { ...base, texts: texts(content), answers, myTurn: base.removerId === playerId,
        options: question && participant && phase.step.kind === 'answer' ? phoneOptions(question) : [],
        me: { participant, stake: phase.stakes[playerId] ?? null,
          answer: phase.answers[playerId] ?? null, answerText: writtenAnswer(phase, question, playerId),
          maxStake: phase.stakeLimits[playerId] ?? Math.max(0, state.players.find(p => p.id === playerId)?.score ?? 0) } };
    }
    case 'question': {
      const { question } = questionOf(state, phase);
      const base = questionBase(state, phase);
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
        timer: base.timer,
        buzzes: questionBuzzes(phase),
        answeringId: phase.step.kind === 'answering' ? phase.step.playerId : null,
        solo: phase.solo && { ...phase.solo },
        results: base.results,
        questionType: base.questionType,
        secret: base.secret,
        auction: base.auction,
        group: base.group,
        answerText: base.answerText,
        waitsForHost: base.waitsForHost,
        me: phase.group?.participants.includes(playerId)
          ? { stake: phase.group.stakes?.[playerId] ?? null, answer: phase.group.answers[playerId] ?? null, answerText: writtenAnswer(phase.group, question, playerId) } : null,
        controls: controlsFor(state, phase, question, playerId),
        texts: contentHidden(phase, question) ? [] : texts(publicTextSource(question.content, phase.step.kind === 'reading')),
        button: playerButton(phase, playerId),
        answers: questionShowsAnswer(phase, question) ? answerTexts(question) : null,
      };
    }
  }
}

function hostRoundTimer(state: State): TimerView | null {
  const { game } = state;
  if (!game || game.roundStartedAt === null) return null;
  if (state.phase.kind !== 'board' && state.phase.kind !== 'question') return null;
  const end = roundEnd(state, game);
  return end === null ? null : timerView({ startedAt: game.roundStartedAt, durationMs: end - game.roundStartedAt }, state);
}

/** Игра в итогах законченной партии: можно оценивать. */
function rateable(state: State): Game | null {
  return state.phase.kind === 'finished' && !state.phase.early ? state.game : null;
}

function hostRating(state: State): HostView['rating'] {
  const game = rateable(state);
  if (!game) return null;
  const votes = [...(game.hostRating === null ? [] : [game.hostRating]), ...Object.values(game.ratings)];
  const average = votes.length ? votes.reduce((sum, vote) => sum + vote, 0) / votes.length : null;
  return { mine: game.hostRating, count: votes.length, average };
}

function playerRating(state: State, playerId: string): PlayerView['rating'] {
  const game = rateable(state);
  return game ? { mine: game.ratings[playerId] ?? null } : null;
}

export function toHostView(state: State, now: number, claims: HostView['claims'] = []): HostView {
  return {
    serverNow: now,
    code: state.code,
    players: state.players.map(publicPlayer),
    pack: packRef(state.pack),
    phase: hostPhase(state),
    mediaContext: screenMediaTarget(state)?.context ?? null,
    canUndo: state.phase.kind !== 'finished' && (state.game?.history.length ?? 0) > 0,
    hostMode: state.hostMode,
    settings: { ...state.settings },
    roundTimer: hostRoundTimer(state),
    hostConnected: state.pausedAt === null,
    claims: claims.map((claim) => ({ ...claim })),
    rating: hostRating(state),
  };
}

export function toScreenView(state: State, now: number): ScreenView {
  return {
    serverNow: now,
    code: state.code,
    players: state.players.map((player) => maskedPlayer(player, scoresPublic(state))),
    showPlayerScores: state.settings.showPlayerScores,
    showScreenParticipants: state.settings.showScreenParticipants,
    pack: packRef(state.pack),
    hostMode: state.hostMode,
    phase: screenPhase(state),
    mediaContext: screenMediaTarget(state)?.context ?? null,
    hostConnected: state.pausedAt === null,
  };
}

/** `null`, если игрока с таким id нет. */
/** Отношение ведущего игрок видит только по длине паузы. */
function sayView(state: State, playerId: string): PlayerView['say'] {
  if (!canTalk(state)) return null;
  const { value, saidAt } = attitudeTo(state, playerId);
  return { pause: saidAt === null ? null : timerView({ startedAt: saidAt, durationMs: sayPauseMs(value) }, state), unwelcome: isUnwelcome(value) };
}

export function toPlayerView(state: State, playerId: string, now: number): PlayerView | null {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) return null;
  return {
    serverNow: now,
    code: state.code,
    me: publicPlayer(me),
    players: state.players.map((player) => maskedPlayer(player, player.id === playerId || scoresPublic(state))),
    showPlayerScores: state.settings.showPlayerScores,
    pack: packRef(state.pack),
    hostMode: state.hostMode,
    phase: playerPhase(state, playerId),
    hostConnected: state.pausedAt === null,
    say: sayView(state, playerId),
    rating: playerRating(state, playerId),
  };
}
