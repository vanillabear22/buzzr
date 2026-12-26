import { describe, expect, it } from 'vitest';
import type { Pack, Question, QuestionType, Round } from '../pack/index.ts';
import { addRandomSpecials, RandomSpecialType } from './random-specials.ts';
import { question, samplePack } from './testing.ts';

const ALL = RandomSpecialType.options;
const first = () => 0;
const last = (max: number) => max - 1;

function round(count: number, special: QuestionType[] = [], kind: Round['kind'] = 'standard'): Round {
  const questions = Array.from({ length: count }, (_, i) => question(100, `Q${i}`, { type: special[i] ?? 'simple' }));
  // две темы: доля считается по раунду, а не по теме
  const half = Math.ceil(count / 2);
  return { name: 'Р', kind, themes: [{ name: 'А', questions: questions.slice(0, half) }, { name: 'Б', questions: questions.slice(half) }] };
}
const packOf = (...rounds: Round[]): Pack => ({ ...samplePack(), rounds });
const questionsOf = (pack: Pack, index = 0): Question[] => pack.rounds[index]?.themes.flatMap((theme) => theme.questions) ?? [];
const specialsOf = (pack: Pack, index = 0) => questionsOf(pack, index).map(({ type }) => type).filter((type) => type !== 'simple');

describe('addRandomSpecials', () => {
  it.each([
    [30, 20, 6],
    [5, 5, 0],
    [10, 15, 2],
    [7, 100, 7],
  ])('%i вопросов, доля %i%% — особых %i', (count, percent, expected) => {
    expect(specialsOf(addRandomSpecials(packOf(round(count)), { percent, types: ALL }, first))).toHaveLength(expected);
  });

  it('случайная доля — от 10 до 25%, своя у каждого раунда', () => {
    const pack = packOf(round(100), round(100));
    const shares = [0, 15];
    const int = (max: number) => (max === 16 ? shares.shift() ?? 0 : 0);
    const result = addRandomSpecials(pack, { percent: null, types: ALL }, int);
    expect([specialsOf(result, 0).length, specialsOf(result, 1).length]).toEqual([10, 25]);
  });

  it('особые вопросы автора не меняются и входят в долю', () => {
    const pack = packOf(round(10, ['secretNoQuestion', 'secretPublicPrice']));
    const more = specialsOf(addRandomSpecials(pack, { percent: 30, types: ['stake'] }, last));
    expect(more).toEqual(['secretNoQuestion', 'secretPublicPrice', 'stake']);
    expect(addRandomSpecials(pack, { percent: 10, types: ALL }, first)).toEqual(pack);
  });

  it('финал и пустой раунд не меняются', () => {
    const pack = packOf(round(4), round(4, [], 'final'), round(0));
    const result = addRandomSpecials(pack, { percent: 100, types: ALL }, first);
    expect(specialsOf(result)).toHaveLength(4);
    expect(result.rounds.slice(1)).toEqual(pack.rounds.slice(1));
  });

  it('тип повторяется, только когда выпали все; счёт общий на раунды', () => {
    const result = addRandomSpecials(packOf(round(3), round(7)), { percent: 100, types: ALL }, first);
    const types = [...specialsOf(result, 0), ...specialsOf(result, 1)];
    expect(new Set(types.slice(0, 5)).size).toBe(5);
    expect(new Set(types.slice(5)).size).toBe(5);
  });

  it('один выбранный тип — все добавленные такие', () => {
    const result = addRandomSpecials(packOf(round(6)), { percent: 50, types: ['stake'] }, last);
    expect(specialsOf(result)).toEqual(['stake', 'stake', 'stake']);
  });

  it('меняется только тип, исходный пакет прежний', () => {
    const pack = samplePack();
    const result = addRandomSpecials(pack, { percent: 100, types: ['secret'] }, first);
    expect(pack).toEqual(samplePack());
    expect(questionsOf(result)).toEqual(questionsOf(pack).map((q) => ({ ...q, type: 'secret' })));
  });
});
