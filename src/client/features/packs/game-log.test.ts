import { describe, expect, it } from 'vitest';
import type { AnswerRecord } from '../../../shared/game/index.ts';
import { groupAnswers, pointsByPlayer } from './game-log.ts';

const answer = (playerId: string, round: number, theme: string, price: number, rest: Partial<AnswerRecord> = {}): AnswerRecord =>
  ({ playerId, round, theme, price, correct: true, delta: price, ...rest });

describe('groupAnswers', () => {
  it('ответы на один вопрос вместе, раунды отдельно, финал отмечен', () => {
    const rounds = groupAnswers([
      answer('a', 0, 'Кино', 100, { correct: false, delta: -100 }), answer('b', 0, 'Кино', 100), answer('b', 0, 'Кино', 200),
      answer('a', 1, 'Космос', 0, { final: true, text: 'Марс' }), answer('b', 1, 'Космос', 0, { final: true }),
    ]);
    expect(rounds.map(({ round, questions }) => [round, questions.map((q) => [q.theme, q.price, q.final, q.answers.map((a) => a.playerId)])])).toEqual([
      [0, [['Кино', 100, false, ['a', 'b']], ['Кино', 200, false, ['b']]]],
      [1, [['Космос', 0, true, ['a', 'b']]]],
    ]);
  });

  it('второй ответ того же игрока — следующий вопрос той же темы и цены', () => {
    const [round] = groupAnswers([answer('a', 0, 'Кино', 100), answer('a', 0, 'Кино', 100)]);
    expect(round?.questions).toHaveLength(2);
  });

  it('очки за раунд: сумма по ответам, по убыванию', () => {
    const [round] = groupAnswers([
      answer('a', 0, 'Кино', 100, { correct: false, delta: -100 }), answer('b', 0, 'Кино', 100), answer('b', 0, 'Кино', 200),
    ]);
    expect(pointsByPlayer(round!.questions)).toEqual([{ playerId: 'b', points: 300 }, { playerId: 'a', points: -100 }]);
  });

  it('пустой лог', () => expect(groupAnswers([])).toEqual([]));
});
