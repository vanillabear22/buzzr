import type { ContentItem, Question } from '../pack/index.ts';
import { frameEnds } from './frames.ts';
import { contentHidden } from './rules.ts';
import { MAX_SHOW_MS } from './config.ts';
import type { FinalPhase, GameSettings, Phase, State } from './state.ts';

/** Показ вопроса: сколько его читают, когда он закончен и с какого момента поэтому идёт отсчёт. */

/** Скорость чтения — как в SIGame, 20 знаков в секунду. */
const READING_MS_PER_CHAR = 50;
const MIN_READING_MS = 1000;

type Item = Pick<ContentItem, 'kind' | 'waitForFinish' | 'durationSec'> & { text?: string };

/** Время на чтение всех текстов подряд: по длине, если автор пакета не задал длительность. */
export function readingTimeMs(items: readonly Item[]): number {
  const texts = items.filter((item) => item.kind === 'text');
  return Math.max(MIN_READING_MS, texts.reduce((sum, { text = '', durationSec }) =>
    sum + (durationSec ? durationSec * 1000 : text.length * READING_MS_PER_CHAR), 0));
}

/** Звук или видео, которые нужно дослушать и досмотреть. */
export const isAwaitedClip = (item: Item) => (item.kind === 'audio' || item.kind === 'video') && item.waitForFinish === true;

/** Конец показа знает только экран: в вопросе есть звук или видео до конца. Кадры ведёт сервер по отсчёту, их не ждём. */
export function screenReportsShown(content: readonly ContentItem[]): boolean {
  return content.some(isAwaitedClip) && frameEnds(content).length === 0;
}

/** Вопрос, который сейчас играют, или вопрос выбранной темы финала. */
export function currentQuestion({ phase, game }: State): Question | null {
  if (!game || (phase.kind !== 'question' && phase.kind !== 'final') || phase.themeIndex === null) return null;
  return game.pack.rounds[game.roundIndex]?.themes[phase.themeIndex]?.questions[phase.kind === 'question' ? phase.questionIndex : 0] ?? null;
}

function visibleQuestion(state: State): Question | null {
  const { phase } = state;
  const question = currentQuestion(state);
  if (!question || (phase.kind !== 'question' && phase.kind !== 'final') || (phase.kind === 'question' ? contentHidden(phase, question) : phase.step.kind === 'remove' || phase.step.kind === 'stake')) return null;
  return question;
}

function withShownAt(state: State, shownAt: number | null): State {
  const { phase } = state;
  if ((phase.kind !== 'question' && phase.kind !== 'final') || phase.shownAt === shownAt) return state;
  return { ...state, phase: { ...phase, shownAt } };
}

/** Все пути, на которых вопрос становится виден, проходят здесь: отмечается, когда его покажут полностью. */
export function markShown(before: State, after: State, at: number): State {
  const question = visibleQuestion(after);
  if (!question || (after.phase.kind !== 'question' && after.phase.kind !== 'final')) return after;
  if (visibleQuestion(before) === question && (before.phase.kind === 'question' || before.phase.kind === 'final')) {
    // отмена вернула снимок, сделанный до конца показа: второй раз экран о нём не сообщит
    return after.phase.shownAt === null && before.phase.shownAt !== null ? withShownAt(after, before.phase.shownAt) : after;
  }
  const waiting = after.screenConnected && screenReportsShown(question.content);
  return withShownAt(after, waiting ? null : (after.pausedAt ?? at) + readingTimeMs(question.content));
}

/** Правильный ответ финала — после раскрытия последнего участника (final-round, У6). */
export function finalAnswerShown(phase: FinalPhase): boolean {
  return phase.step.kind === 'reveal' && phase.revealed >= phase.revealOrder.length;
}

function visibleAnswer(state: State): Question | null {
  const { phase } = state;
  const shown = phase.kind === 'question' ? phase.step.kind === 'reveal' : phase.kind === 'final' && finalAnswerShown(phase);
  return shown ? currentQuestion(state) : null;
}

/** Показ ответа начался: отмечается, когда его прочитают, а звук и видео в нём доиграют. */
export function markAnswerShown(before: State, after: State, at: number): State {
  const question = visibleAnswer(after);
  if (!question || visibleAnswer(before) === question) return after;
  // у `secretNoQuestion` на экране только кому и сколько досталось: о конце показа ответа он не сообщит
  const hidden = after.phase.kind === 'question' && question.type === 'secretNoQuestion';
  const shown: Item[] = hidden ? [] : [...question.answers.map((text) => ({ kind: 'text' as const, text })), ...question.answerContent];
  const waiting = after.screenConnected && shown.some(isAwaitedClip);
  return { ...after, revealShownAt: waiting ? null : (after.pausedAt ?? at) + readingTimeMs(shown) };
}

/** Экран показал вопрос или ответ либо экрана больше нет: ждать нечего. */
export function finishShow(state: State, at: number): State {
  const { phase } = state;
  const shownAt = state.pausedAt ?? at;
  const after = state.revealShownAt === null ? { ...state, revealShownAt: shownAt } : state;
  if ((phase.kind !== 'question' && phase.kind !== 'final') || phase.shownAt !== null) return after;
  return withShownAt(after, shownAt);
}

/** До какого времени автоведущий ждёт экран, который не сообщает о конце звука или видео; `null` — ждать нечего. */
export function showDeadline(state: State): number | null {
  const { phase, hostMode, stepAt } = state;
  if (hostMode !== 'auto') return null;
  const waiting = visibleAnswer(state)
    ? state.revealShownAt === null
    : visibleQuestion(state) !== null && (phase.kind === 'question' || phase.kind === 'final') && phase.shownAt === null;
  return waiting ? stepAt + MAX_SHOW_MS : null;
}

/** Начало отсчёта шага, начатого в `startedAt`: не раньше конца показа вопроса; `null` — вопрос ещё показывают. */
export function countdownStart(settings: GameSettings, phase: Extract<Phase, { kind: 'question' | 'final' }>, startedAt: number): number | null {
  // кнопки и ответы всех открывает ведущий: он сам решил, что вопрос показан
  const openedByHost = settings.openButtons === 'host' && phase.kind === 'question' && !phase.solo;
  // при ручном открытии настройки времени на пульте нет, поэтому она и не действует
  if (openedByHost || (settings.openButtons === 'auto' && settings.questionTimer === 'now')) return startedAt;
  return phase.shownAt === null ? null : Math.max(startedAt, phase.shownAt);
}
