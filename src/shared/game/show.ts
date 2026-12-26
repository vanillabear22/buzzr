import type { ContentItem, Question } from '../pack/index.ts';
import { frameEnds } from './frames.ts';
import { contentHidden } from './rules.ts';
import type { GameSettings, Phase, State } from './state.ts';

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

function visibleQuestion({ phase, game }: State): Question | null {
  if (!game || (phase.kind !== 'question' && phase.kind !== 'final') || phase.themeIndex === null) return null;
  const question = game.pack.rounds[game.roundIndex]?.themes[phase.themeIndex]?.questions[phase.kind === 'question' ? phase.questionIndex : 0];
  if (!question || (phase.kind === 'question' ? contentHidden(phase, question) : phase.step.kind === 'remove' || phase.step.kind === 'stake')) return null;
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

/** Экран показал вопрос или его больше нет: ждать нечего. */
export function finishShow(state: State, at: number): State {
  const { phase } = state;
  if ((phase.kind !== 'question' && phase.kind !== 'final') || phase.shownAt !== null) return state;
  return withShownAt(state, state.pausedAt ?? at);
}

/** Начало отсчёта шага, начатого в `startedAt`: не раньше конца показа вопроса; `null` — вопрос ещё показывают. */
export function countdownStart(settings: GameSettings, phase: Extract<Phase, { kind: 'question' | 'final' }>, startedAt: number): number | null {
  // кнопки и ответы всех открывает ведущий: он сам решил, что вопрос показан
  const openedByHost = settings.openButtons === 'host' && phase.kind === 'question' && !phase.solo;
  // при ручном открытии настройки времени на пульте нет, поэтому она и не действует
  if (openedByHost || (settings.openButtons === 'auto' && settings.questionTimer === 'now')) return startedAt;
  return phase.shownAt === null ? null : Math.max(startedAt, phase.shownAt);
}
