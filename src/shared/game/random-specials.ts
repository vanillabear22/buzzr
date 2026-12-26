import { z } from 'zod';
import type { Pack, Question } from '../pack/index.ts';

/** Типы, которыми может стать обычный вопрос. */
export const RandomSpecialType = z.enum(['stake', 'noRisk', 'secret', 'forAll', 'stakeAll']);
export type RandomSpecialType = z.infer<typeof RandomSpecialType>;

export const RANDOM_SPECIALS_PERCENT = { min: 5, max: 100 } as const;

/** Выбор ведущего на одну партию: доля особых вопросов в раунде и их типы. */
export const RandomSpecials = z.object({
  /** `null` — у каждого раунда своя случайная доля 10–25%. */
  percent: z.int().min(RANDOM_SPECIALS_PERCENT.min).max(RANDOM_SPECIALS_PERCENT.max).nullable(),
  types: z.array(RandomSpecialType).min(1).max(RandomSpecialType.options.length),
});
export type RandomSpecials = z.infer<typeof RandomSpecials>;

/**
 * Копия пакета, где часть обычных вопросов обычных раундов стала особыми; вопросы автора входят в долю.
 * `int(max)` — случайное целое в [0, max).
 */
export function addRandomSpecials(pack: Pack, { percent, types }: RandomSpecials, int: (max: number) => number): Pack {
  const take = <T>(list: T[]) => list.splice(int(list.length), 1)[0] as T;
  // мешок общий на все раунды: тип повторяется, только когда выпали все
  let bag: RandomSpecialType[] = [];
  const rounds = pack.rounds.map((round) => {
    if (round.kind !== 'standard') return round;
    const questions = round.themes.flatMap((theme) => theme.questions);
    const simple = questions.filter((question) => question.type === 'simple');
    const share = percent ?? 10 + int(16);
    const need = Math.round((questions.length * share) / 100) - (questions.length - simple.length);
    const changed = new Map<Question, RandomSpecialType>();
    while (changed.size < need && simple.length > 0) {
      if (bag.length === 0) bag = [...types];
      changed.set(take(simple), take(bag));
    }
    return {
      ...round,
      themes: round.themes.map((theme) => ({
        ...theme,
        questions: theme.questions.map((question) => ({ ...question, type: changed.get(question) ?? question.type })),
      })),
    };
  });
  return { ...pack, rounds };
}
