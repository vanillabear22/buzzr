import type { ContentItem, Question } from '../pack/index.ts';
import { contentHidden } from './rules.ts';
import type { Phase } from './state.ts';

type QuestionPhase = Extract<Phase, { kind: 'question' }>;

/**
 * Концы кадров: вопрос из нескольких изображений, которые сменяют друг друга. Текст перед изображением — в его кадре.
 * Пусто — кадров нет, порядок ведёт сам экран: изображение одно или по очереди идут звук и видео (их нужно досмотреть).
 */
export function frameEnds(content: readonly ContentItem[]): number[] {
  const last = content.findLastIndex((item) => item.kind !== 'html');
  const waiting = content.flatMap((item, index) =>
    (index < last && item.waitForFinish && item.kind !== 'text' && item.kind !== 'html' ? [{ kind: item.kind, end: index + 1 }] : []));
  const [first] = waiting;
  if (!first || waiting.some((item) => item.kind !== 'image')) return [];
  if (!content.slice(first.end).some((item) => item.kind === 'image')) return [];
  return [...waiting.map((item) => item.end), content.length];
}

/** Какие элементы контента сейчас на экране; `null` — кадров нет, вопрос скрыт или уже показан ответ. */
export function shownFrames(phase: QuestionPhase, question: Question): { start: number; end: number } | null {
  const ends = frameEnds(question.content);
  if (ends.length === 0 || phase.step.kind === 'reveal' || contentHidden(phase, question)) return null;
  if (phase.frame === 'all') return { start: 0, end: question.content.length };
  return { start: ends[phase.frame - 1] ?? 0, end: ends[phase.frame] ?? question.content.length };
}

/** Следующий кадр; на последнем остаётся он же. */
export function nextFrame(frame: QuestionPhase['frame'], question: Question): QuestionPhase['frame'] {
  return frame === 'all' ? frame : Math.min(frame + 1, frameEnds(question.content).length - 1);
}
