import { useEffect, useState } from 'react';
import type { AnswerResultView } from '../../../shared/game/index.ts';
import { formatDelta } from '../../lib/format.ts';
import { m } from '../../i18n/index.ts';

export interface ScoreResult {
  kind: 'correct' | 'wrong';
  /** «Верно! +300» / «Неверно −300». */
  text: string;
}

/** Текст плашки по итогу ответа. */
export function describeScoreResult(result: Pick<AnswerResultView, 'correct' | 'delta'>): ScoreResult {
  const amount = Math.abs(result.delta);
  if (result.correct) return { kind: 'correct', text: amount === 0 ? m.game_result_correct() : m.game_result_correct_delta({ delta: formatDelta(amount) }) };
  // вопрос без риска: за неверный ответ не списывают
  return { kind: 'wrong', text: amount === 0 ? m.game_result_wrong_free() : m.game_result_wrong({ delta: formatDelta(-amount) }) };
}

/** Итоги ответов этого игрока в текущем вопросе, по порядку. */
export function myResults(results: readonly AnswerResultView[], playerId: string): AnswerResultView[] {
  return results.filter((r) => r.playerId === playerId);
}

export const SCORE_RESULT_MS = 1800;

/**
 * Плашка на `SCORE_RESULT_MS`, когда у игрока появился новый итог ответа. Итоги, которые уже были
 * при первом рендере (перезагрузка страницы), и откат через undo плашку не показывают.
 */
export function useScoreResult(results: readonly AnswerResultView[], playerId: string): ScoreResult | null {
  const mine = myResults(results, playerId);
  const [tracked, setTracked] = useState<{ count: number; result: ScoreResult | null }>({ count: mine.length, result: null });
  if (tracked.count !== mine.length) {
    const latest = mine.at(-1);
    setTracked({ count: mine.length, result: mine.length > tracked.count && latest ? describeScoreResult(latest) : null });
  }

  const { result } = tracked;
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setTracked((current) => ({ ...current, result: null })), SCORE_RESULT_MS);
    return () => clearTimeout(timer);
  }, [result]);
  return result;
}
