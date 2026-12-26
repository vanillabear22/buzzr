import type { AnswerRecord } from '../../../shared/game/index.ts';

export interface LogQuestion {
  theme: string;
  price: number;
  final: boolean;
  answers: AnswerRecord[];
}

/** Сколько очков каждый набрал ответами, по убыванию. Ручных правок счёта в логе нет. */
export function pointsByPlayer(questions: readonly LogQuestion[]): { playerId: string; points: number }[] {
  const points = new Map<string, number>();
  for (const { playerId, delta } of questions.flatMap((question) => question.answers)) {
    points.set(playerId, (points.get(playerId) ?? 0) + delta);
  }
  return [...points].map(([playerId, sum]) => ({ playerId, points: sum })).sort((a, b) => b.points - a.points);
}

/**
 * Лог партии по раундам и вопросам. Номера вопроса в логе нет, поэтому вопрос — это ответы подряд на одну тему
 * и цену; повторный ответ того же игрока — уже следующий такой же вопрос.
 */
export function groupAnswers(answers: readonly AnswerRecord[]): { round: number; questions: LogQuestion[] }[] {
  const rounds: { round: number; questions: LogQuestion[] }[] = [];
  for (const answer of answers) {
    let round = rounds.at(-1);
    if (round?.round !== answer.round) {
      round = { round: answer.round, questions: [] };
      rounds.push(round);
    }
    const last = round.questions.at(-1);
    const final = answer.final === true;
    const same = last && last.theme === answer.theme && last.price === answer.price && last.final === final
      && !last.answers.some((other) => other.playerId === answer.playerId);
    if (same) last.answers.push(answer);
    else round.questions.push({ theme: answer.theme, price: answer.price, final, answers: [answer] });
  }
  return rounds;
}
