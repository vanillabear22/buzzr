import type { ContentItem, Question } from '../pack/index.ts';
import type { GameSettings, HostMode, Phase, Player, Step } from './state.ts';

/**
 * Общие правила спецвопросов: ими пользуются и reducer (валидация), и views (подсказки игроку).
 * Чистые функции без состояния комнаты целиком.
 */

/**
 * Допустимые цены «кота в мешке»: `min, min+step, …, max`; при `step = 0` — `min` и `max`.
 * Без `priceRange` — только номинал. Всегда непусто, по возрастанию, без повторов.
 */
export function secretPriceRange(question: Question) {
  return question.priceRange ?? { min: question.price, max: question.price, step: 0 };
}

export function acceptsPrice(range: ReturnType<typeof secretPriceRange>, price: number) {
  return price === range.min || price === range.max || (Number.isSafeInteger(price) && price > range.min &&
    price < range.max && range.step > 0 && (price - range.min) % range.step === 0);
}

/**
 * Кому выбирающий может отдать вопрос: `any` — любому, `exceptCurrent` (по умолчанию) — кроме себя;
 * если других игроков нет — себе.
 */
export function secretTargets(players: readonly Player[], question: Question, chooserId: string | null): string[] {
  const all = players.map((player) => player.id);
  if ((question.selectionMode ?? 'exceptCurrent') === 'any') return all;
  const others = all.filter((id) => id !== chooserId);
  return others.length > 0 ? others : all.filter((id) => id === chooserId);
}

/**
 * Кто отвечает после неверного ответа в режиме очереди. `buzzes` идут по порядку прихода, поздние нажатия
 * во время ответа — в конце: это и есть очередь.
 */
export function nextInQueue(settings: GameSettings, buzzes: readonly { playerId: string }[], excluded: readonly string[]): string | null {
  if (settings.answerOrder !== 'queue') return null;
  return buzzes.find((buzz) => !excluded.includes(buzz.playerId))?.playerId ?? null;
}

/** Текст без регистра, ё, знаков препинания, кавычек и лишних пробелов. Минус перед числом остаётся: −5 и 5 — разные ответы. */
function normalizeAnswer(text: string): string {
  return text.normalize('NFKC').toLowerCase().replaceAll('ё', 'е')
    .replace(/(?<![\p{L}\p{N}])[-−–—](?=\p{N})/gu, '\u2212')
    .replace(/[.,;:!?…"'`«»„“”‚‘’()[\]{}/\\—–-]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/**
 * Вердикт системы: с вариантами — совпала ли метка с правильной. Текст сверяется с ответами пакета только при
 * автоведущем; `null` — решает ведущий.
 */
export function checkAnswer(question: Question, answer: string, hostMode: HostMode): boolean | null {
  if (question.options) return answer === question.answers[0];
  if (hostMode === 'human') return null;
  if (answer.trim() === '') return false;
  const text = normalizeAnswer(answer);
  // от ответа из одних знаков («?») ничего не осталось: совпадением это не считается
  if (text === '') return null;
  const matches = (answers: readonly string[]) => answers.some((item) => normalizeAnswer(item) === text);
  return matches(question.answers) ? true : matches(question.wrongAnswers) ? false : null;
}

/** Ответ строкой для людей: «метка. текст», у изображения — метка; без вариантов ответ как есть. */
export function answerText(question: { options?: readonly { label: string; item: ContentItem }[] | undefined } | undefined, answer: string): string {
  const option = question?.options?.find(({ label }) => label === answer);
  return option?.item.kind === 'text' ? `${option.label}. ${option.item.text}` : answer;
}

type StakeStep = Extract<Step, { kind: 'stake' }>;

export interface StakeOptions {
  /** Минимальная обычная ставка. Повышение возможно, только если `minRaise <= max`. */
  minRaise: number;
  /** Максимальная обычная ставка. */
  max: number;
  canPass: boolean;
  canAllIn: boolean;
}

/**
 * Что может поставить игрок со счётом `score` при текущей ставке `bid` аукциона с номиналом `nominal`.
 * - Первая ставка (`bid === null`, ходит выбравший): от номинала до max(счёт, номинал), пас нельзя,
 *   ва-банк — если счёт больше номинала.
 * - Дальше: пас; повышение до своего счёта, если ставка не ва-банк; ва-банк, если счёт больше ставки.
 * Ставка, равная всему счёту, считается ва-банком.
 */
export function stakeOptions(score: number, bid: StakeStep['bid'], nominal: number): StakeOptions {
  if (bid === null) {
    return { minRaise: nominal, max: Math.max(score, nominal), canPass: false, canAllIn: score > nominal };
  }
  const minRaise = bid.amount + 1;
  return {
    minRaise,
    max: bid.allIn ? minRaise - 1 : Math.max(0, score),
    canPass: true,
    canAllIn: score > bid.amount,
  };
}

/** Может ли игрок со счётом `score` ещё что-то сделать кроме паса. Иначе пасует автоматически. */
export function canOutbid(score: number, bid: StakeStep['bid']): boolean {
  return bid === null || score > bid.amount;
}

/**
 * Порядок хода, начиная с `firstId`, затем остальные по возрастанию счёта
 * (при равенстве — по порядку входа). Используется в аукционе (`firstId` — выбравший),
 * а также в финале для вычёркивания тем и раскрытия (`firstId = null`).
 */
export function turnOrder(players: readonly Player[], firstId: string | null): string[] {
  const rest = players
    .map((player, index) => ({ player, index }))
    .filter(({ player }) => player.id !== firstId)
    .sort((a, b) => a.player.score - b.player.score || a.index - b.index)
    .map(({ player }) => player.id);
  return firstId !== null && players.some((player) => player.id === firstId) ? [firstId, ...rest] : rest;
}

/** Контент вопроса не показывают: пока видны только тема и цена, идёт передача или торг, а у «кота без вопроса» вопроса нет вовсе. */
export function contentHidden(phase: Extract<Phase, { kind: 'question' }>, question: Question): boolean {
  if (phase.step.kind === 'reading' && phase.step.intro) return true;
  return ['secretGive', 'secretPrice', 'stake', 'groupStake'].includes(phase.step.kind) || question.type === 'secretNoQuestion';
}
