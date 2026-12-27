import { describe, expect, it } from 'vitest';
import type { Action } from './actions.ts';
import { hostContext, hostMoment, questionInPlay } from './host-context.ts';
import { reduce } from './reduce.ts';
import { AnswerRecord, State } from './state.ts';
import { lobbyWith, run, samplePack, started } from './testing.ts';
import { toHostView, toPlayerView, toScreenView } from './views.ts';

const auto = (at = 0): Action => ({ type: 'setHostMode', at, mode: 'auto' });
const say = (at: number, playerId = 'p1'): Action => ({ type: 'say', at, playerId });
const attitude = (value: number, playerId = 'p1', note = 'хамит'): Action => ({ type: 'setAttitudes', at: 0, changes: [{ playerId, value, note }] });
const codeOf = (state: State, action: Action) => {
  const result = reduce(state, action);
  return result.ok ? null : result.error.code;
};
const talk = (...actions: Action[]) => run(started(), auto(), ...actions);

describe('сообщение ведущему', () => {
  it.each([[5, 15], [3, 15], [2, 30], [0, 30], [-2, 30], [-3, 90], [-5, 90]])('при отношении %i следующее — через %i с', (value, seconds) => {
    const state = talk(attitude(value), say(1000));
    expect(codeOf(state, say(1000 + seconds * 1000 - 1))).toBe('too_many_requests');
    expect(codeOf(state, say(1000 + seconds * 1000))).toBeNull();
    expect(codeOf(state, say(1001, 'p2'))).toBeNull();
    expect(toPlayerView(state, 'p1', 0)?.say).toEqual({ pause: { startedAt: 1000, durationMs: seconds * 1000, pausedAt: null }, unwelcome: value <= -3 });
  });

  it('отношение изменилось во время паузы — она считается по новому', () => {
    const state = talk(say(1000));
    expect(codeOf(run(state, attitude(4)), say(16_000))).toBeNull();
    expect(codeOf(run(state, attitude(-4)), say(31_000))).toBe('too_many_requests');
  });

  it('у человека и в лобби говорить не с кем', () => {
    for (const state of [started(), run(lobbyWith(2), auto())]) {
      expect(codeOf(state, say(1))).toBe('wrong_phase');
      expect(toPlayerView(state, 'p1', 0)?.say).toBeNull();
    }
    expect(codeOf(talk(), say(1, 'нет'))).toBe('player_not_found');
    expect(toPlayerView(talk(), 'p1', 0)?.say).toEqual({ pause: null, unwelcome: false });
    expect(codeOf(talk({ type: 'finishGame', at: 1 }), say(2))).toBeNull();
  });
});

describe('отношение', () => {
  it('не выходит за −5 и +5, причина до 300 знаков, удалённый игрок пропускается', () => {
    const state = talk(attitude(99), attitude(-99, 'p2', 'я'.repeat(500)), attitude(1, 'нет'));
    expect(state.attitudes).toEqual({ p1: { value: 5, note: 'хамит', saidAt: null }, p2: { value: -5, note: 'я'.repeat(300), saidAt: null } });
    expect(State.parse(state).attitudes).toEqual(state.attitudes);
  });

  it('отмена и «Сыграть ещё» не сбрасывают, удаление игрока стирает', () => {
    const state = talk({ type: 'next', at: 1 }, attitude(-4), say(1000));
    const kept = { p1: { value: -4, note: 'хамит', saidAt: 1000 } };
    expect(run(state, { type: 'undo', at: 2000 }).attitudes).toEqual(kept);
    const lobby = run(state, { type: 'finishGame', at: 2000 }, { type: 'resetToLobby', at: 2001 });
    expect(lobby.attitudes).toEqual(kept);
    expect(run(lobby, { type: 'removePlayer', at: 2002, playerId: 'p1' }).attitudes).toEqual({});
    const inGame = run(state, { type: 'setConnected', at: 2000, id: 'p1', connected: false }, { type: 'removePlayer', at: 2001, playerId: 'p1' });
    expect(inGame.attitudes).toEqual({});
  });

  it('ни одна роль не видит ни числа, ни причины', () => {
    const state = talk(attitude(-4), say(1000));
    for (const view of [toHostView(state, 0), toScreenView(state, 0), toPlayerView(state, 'p1', 0), toPlayerView(state, 'p2', 0)]) {
      expect(JSON.stringify(view)).not.toMatch(/хамит|attitude|-4/);
    }
  });

  it('сохранённая комната прежней версии читается', () => {
    const { attitudes, ...old } = started();
    expect(attitudes).toEqual({});
    expect(State.parse(old).attitudes).toEqual({});
  });
});

describe('что знает ведущий', () => {
  const answered = () => talk({ type: 'next', at: 1 }, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 1 }, { type: 'openButtons', at: 3 },
    { type: 'buzz', at: 4, playerId: 'p2' }, { type: 'timeout', at: 5000, random: 0 }, { type: 'submitAnswer', at: 5001, by: 'p2', text: 'ответ q2' });

  it('после показа — вопрос, правильный ответ, вердикт, счёт и отношение, с именами вместо id', () => {
    const state = run(answered(), attitude(-2, 'p2'));
    const context = hostContext(state);
    const name = state.players[1]!.name;
    expect(context.screen).toMatchObject({ step: 'reveal', theme: 'А', question: 'Q2', correctAnswers: ['ответ Q2'], turn: name, results: [{ player: name, correct: true, points: 200 }] });
    expect(context.lastAnswers).toEqual([{ player: name, theme: 'А', price: 200, question: 'Q2', correctAnswers: ['ответ Q2'], answer: 'ответ q2', correct: true, points: 200 }]);
    expect(context.players[1]).toEqual({ name, score: 200, online: true, attitude: -2, attitudeNote: 'хамит' });
    expect(JSON.stringify(context)).not.toMatch(/"p\d"/);
  });

  it('запись прежней версии без номера вопроса читается, в контексте она без вопроса; записей не больше десяти', () => {
    const state = answered();
    const { cell, ...old } = state.game!.answers[0]!;
    expect(cell).toEqual({ theme: 0, question: 1 });
    const answers = Array.from({ length: 12 }, () => AnswerRecord.parse(old));
    const { lastAnswers } = hostContext({ ...state, game: { ...state.game!, answers } });
    expect(lastAnswers).toHaveLength(10);
    expect(lastAnswers[0]).not.toHaveProperty('question');
  });

  it('события: заставка, показ ответа, итоги; пока вопрос играют, ведущий молчит', () => {
    const intro = talk();
    const board = run(intro, { type: 'next', at: 1 });
    const reading = run(board, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 1 });
    const reveal = answered();
    expect([intro, board, reading, reveal, run(reveal, { type: 'finishGame', at: 9000 })].map((state) => [hostMoment(state)?.key ?? null, questionInPlay(state)]))
      .toEqual([['round:0', false], [null, false], [null, true], ['reveal:0:0:1', false], ['finished', false]]);
  });

  it('финал: молчит от вопроса до раскрытия последнего; в логе — вопрос финала', () => {
    const pack = { ...samplePack(), rounds: samplePack().rounds.slice(0, 2) };
    const stake = (playerId: string): Action => ({ type: 'groupStake', at: 10, playerId, amount: 10 });
    const write = (playerId: string): Action => ({ type: 'groupAnswer', at: 11, playerId, text: 'ответ f' });
    const staking = run(lobbyWith(2), auto(), { type: 'startGame', at: 0, pack, random: 0 }, { type: 'adjustScore', at: 1, playerId: 'p1', score: 100 },
      { type: 'adjustScore', at: 1, playerId: 'p2', score: 200 }, { type: 'skipRound', at: 2 });
    expect(questionInPlay(staking)).toBe(false);
    const answering = run(staking, stake('p1'), stake('p2'));
    const one = run(answering, write('p1'), write('p2'), { type: 'next', at: 12 });
    const all = run(one, { type: 'next', at: 13 });
    expect([answering, one, all].map((state) => [questionInPlay(state), hostMoment(state)?.kind])).toEqual([[true, undefined], [true, undefined], [false, 'reveal']]);
    expect(hostContext(all).lastAnswers[0]).toMatchObject({ question: 'F', correctAnswers: ['ответ F'], points: 10 });
  });
});
