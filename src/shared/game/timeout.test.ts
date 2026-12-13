import { describe, expect, it } from 'vitest';
import type { Action } from './actions.ts';
import { reduce } from './reduce.ts';
import type { State } from './state.ts';
import { lobbyWith, question, run, samplePack } from './testing.ts';

/** Все состояния, через которые прошла серия действий, включая исходное. */
function trail(start: State, ...actions: Action[]): State[] {
  const states = [start];
  for (const action of actions) states.push(run(states[states.length - 1]!, action));
  return states;
}

function gameStates(): State[] {
  const types = ['simple', 'secret', 'secretNoQuestion', 'stake', 'noRisk'] as const;
  const ordinary = { kind: 'standard' as const, name: 'Раунд', themes: [{ name: 'Т', questions: types.map(type =>
    question(100, type, { type, priceRange: { min: 10, max: 30, step: 10 } })) }] };
  const final = { kind: 'final' as const, name: 'Финал', themes: ['А', 'Б', 'В'].map(name => ({ name, questions: [question(0, name)] })) };
  const lobby = lobbyWith(3);
  const intro = run(lobby, { type: 'startGame', at: 0, random: 0, pack: { ...samplePack(), rounds: [ordinary, final] } },
    { type: 'adjustScore', at: 0, playerId: 'p1', score: 500 }, { type: 'adjustScore', at: 0, playerId: 'p2', score: 500 });
  const board = run(intro, { type: 'next', at: 1 });
  const pick = (questionIndex: number) => run(board, { type: 'pick', at: 2, themeIndex: 0, questionIndex });
  const simple = trail(pick(0), { type: 'openButtons', at: 3 }, { type: 'buzz', at: 4, playerId: 'p1' },
    { type: 'timeout', at: 100, random: 0 }, { type: 'judge', at: 101, correct: false }, { type: 'reveal', at: 102 });
  const secret = trail(pick(1), { type: 'giveSecret', at: 3, targetId: 'p2' }, { type: 'choosePrice', at: 4, price: 20 });
  const noQuestion = trail(pick(2), { type: 'giveSecret', at: 3, targetId: 'p2' }, { type: 'choosePrice', at: 4, price: 20 });
  const stake = trail(pick(3), { type: 'stake', at: 3, by: 'p1', bid: { kind: 'raise', amount: 100 } });
  const noRisk = trail(pick(4));
  const finalStart = run(board, { type: 'skipRound', at: 5, random: 0 });
  const finalSteps = trail(finalStart, { type: 'removeTheme', at: 6, themeIndex: 0 }, { type: 'removeTheme', at: 7, themeIndex: 1 },
    { type: 'finalStake', at: 8, playerId: 'p1', amount: 1 }, { type: 'finalStake', at: 8, playerId: 'p2', amount: 1 },
    { type: 'finalAnswer', at: 9, playerId: 'p1', text: 'а' }, { type: 'finalAnswer', at: 9, playerId: 'p2', text: 'б' },
    { type: 'finalJudge', at: 10, playerId: 'p1', correct: true }, { type: 'finalJudge', at: 10, playerId: 'p2', correct: false },
    { type: 'next', at: 11 }, { type: 'next', at: 12 }, { type: 'next', at: 13 });
  const paused = run(simple[1]!, { type: 'setHostConnected', at: 20, connected: false });
  // испорченное состояние: вопрос, которого нет в раунде
  const broken: State = { ...stake[0]!, phase: { ...(stake[0]!.phase as Extract<State['phase'], { kind: 'question' }>), questionIndex: 99 } };
  return [lobby, intro, board, ...simple, ...secret, ...noQuestion, ...stake, ...noRisk, ...finalSteps, paused, broken];
}

describe('timeout', () => {
  it('в любой фазе и на любом шаге не даёт ошибки', () => {
    const states = gameStates();
    const steps = new Set(states.map(s => s.phase.kind + ('step' in s.phase ? ':' + s.phase.step.kind : '')));
    expect(steps).toEqual(new Set(['lobby', 'roundIntro', 'board', 'finished',
      ...['reading', 'open', 'answering', 'reveal', 'secretGive', 'secretPrice', 'stake'].map(k => 'question:' + k),
      ...['remove', 'stake', 'answer', 'judge', 'reveal'].map(k => 'final:' + k)]));
    for (const state of states) {
      for (const at of [0, 1e12]) {
        for (const random of [0, 0.999]) expect(reduce(state, { type: 'timeout', at, random }).ok).toBe(true);
      }
    }
  });
});
