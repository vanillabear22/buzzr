import { describe, expect, it } from 'vitest';
import { Action } from './actions.ts';
import { BUZZ_WINDOW_MS, FALSE_START_PENALTY_MS, UNDO_HISTORY_DEPTH } from './config.ts';
import { reduce } from './reduce.ts';
import { createLobby, DEFAULT_SETTINGS, State } from './state.ts';
import { nextDeadline } from './timers.ts';
import { inQuestion, lobbyWith, must, opened, question, run, samplePack, started } from './testing.ts';

const BUZZ_TIMEOUT_MS = DEFAULT_SETTINGS.buzzSec * 1000;

describe('вопрос без риска', () => {
  const pack = {
    ...samplePack(),
    rounds: [{ name: 'Раунд', kind: 'standard' as const, themes: [{ name: 'Тема', questions: [question(200, 'Q', { type: 'noRisk' })] }] }],
  };
  it.each([true, false])('выбравший отвечает без кнопок, вердикт %s завершает вопрос', (correct) => {
    const answering = run(lobbyWith(2),
      { type: 'startGame', at: 0, pack, random: 0.9 },
      { type: 'next', at: 1 },
      { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 },
    );
    expect(answering.phase).toMatchObject({ step: { kind: 'answering', playerId: 'p2' }, solo: { win: 400, lose: 0 } });
    expect(code(answering, { type: 'buzz', playerId: 'p1', at: 3 })).toBe('single_answerer');
    const judged = run(answering, { type: 'judge', at: 4, correct });
    expect(judged.phase).toMatchObject({ step: { kind: 'awaitReveal', reason: correct ? 'correct' : 'wrong' } });
    expect(score(judged, 'p2')).toBe(correct ? 400 : 0);
    expect(judged.phase).toMatchObject({ results: [{ playerId: 'p2', correct, delta: correct ? 400 : 0 }] });
    if (!correct && judged.phase.kind === 'question') expect(Object.is(judged.phase.results[0]?.delta, 0)).toBe(true);
    expect(judged.game?.stats.p2).toEqual({ correct: Number(correct), wrong: Number(!correct) });
    const restored = run(judged, { type: 'undo', at: 5 });
    expect(score(restored, 'p2')).toBe(0);
    expect(restored.phase).toMatchObject({ step: { kind: 'answering', playerId: 'p2' } });
  });
});

it('Сыграть ещё доступно только из итогов и сохраняет состав и сбрасывает пакет', () => {
  const lobby = lobbyWith(2);
  const reset = { type: 'resetToLobby' as const, at: 5 };
  expect(code(lobby, reset)).toBe('wrong_phase');
  const active = run(lobby, { type: 'startGame', at: 0, pack: samplePack(), random: 0 });
  expect(code(active, reset)).toBe('wrong_phase');
  const finished = run(active, { type: 'adjustScore', playerId: 'p1', score: 300, at: 1 },
    { type: 'skipRound', at: 2 }, { type: 'skipRound', at: 3 });
  expect(run(finished, reset)).toEqual({ ...lobby, pack: null });
});

function code(state: State, action: Action): string {
  const result = reduce(state, action);
  if (result.ok) throw new Error('expected rule error');
  return result.error.code;
}

const score = (state: State, id: string) => state.players.find((p) => p.id === id)?.score;

describe('startGame', () => {
  it('→ roundIntro первого играбельного раунда, выбирающий из random, пустая история', () => {
    const state = run(lobbyWith(4), { type: 'startGame', at: 0, pack: samplePack(), random: 0.5 });
    expect(state.phase).toEqual({ kind: 'roundIntro' });
    expect(state.game?.chooserId).toBe('p3');
    expect(state.game?.roundIndex).toBe(0);
    expect(state.game?.history).toEqual([]);
    expect(state.game?.stats).toEqual({
      p1: { correct: 0, wrong: 0 },
      p2: { correct: 0, wrong: 0 },
      p3: { correct: 0, wrong: 0 },
      p4: { correct: 0, wrong: 0 },
    });
  });

  it('random почти 1 не выходит за пределы списка', () => {
    const state = run(lobbyWith(2), { type: 'startGame', at: 0, pack: samplePack(), random: 0.999999 });
    expect(state.game?.chooserId).toBe('p2');
  });

  it('без игроков → no_players, без пакета → no_pack, не из лобби → not_in_lobby', () => {
    const start: Action = { type: 'startGame', at: 0, pack: samplePack(), random: 0 };
    expect(code(run(createLobby('ABCD'), { type: 'selectPack', at: 0, pack: { id: 'x', name: 'x' } }), start)).toBe('no_players');
    expect(code(run(createLobby('ABCD'), { type: 'playerJoin', at: 0, playerId: 'a', name: 'a' }), start)).toBe('no_pack');
    expect(code(started(), start)).toBe('not_in_lobby');
  });

  it('пакет без играбельных раундов → сразу finished', () => {
    const pack = samplePack();
    const state = run(lobbyWith(1), {
      type: 'startGame',
      at: 0,
      pack: { ...pack, rounds: pack.rounds.slice(1, 3) },
      random: 0,
    });
    expect(state.phase.kind).toBe('finished');
  });

  it('обнуляет счёт', () => {
    let state = lobbyWith(1);
    state = { ...state, players: state.players.map((p) => ({ ...p, score: 500 })) };
    state = run(state, { type: 'startGame', at: 0, pack: samplePack(), random: 0 });
    expect(score(state, 'p1')).toBe(0);
  });

  it('selectPack недоступен в игре, playerJoin — доступен', () => {
    const state = started();
    expect(code(state, { type: 'selectPack', at: 0, pack: { id: 'x', name: 'x' } })).toBe('not_in_lobby');
    const joined = run(state, { type: 'playerJoin', at: 5, playerId: 'new', name: 'Новый' });
    expect(score(joined, 'new')).toBe(0);
  });
});

describe('next / pick', () => {
  it('roundIntro → board', () => {
    expect(run(started(), { type: 'next', at: 1 }).phase).toEqual({ kind: 'board' });
  });

  it('pick ведущего → question/reading', () => {
    const board = run(started(), { type: 'next', at: 1 });
    const picked = run(board, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 1 });
    expect(picked.phase).toEqual({
      kind: 'question',
      themeIndex: 0,
      questionIndex: 1,
      excluded: [],
      solo: null,
      results: [],
      step: { kind: 'reading', startedAt: 2, falseStarts: {} },
    });
    expect(run(board, { type: 'pick', at: 2, themeIndex: 1, questionIndex: 0 }).phase.kind).toBe('question');
  });

  it('нет ячейки → question_not_found', () => {
    const board = run(started(), { type: 'next', at: 1 });
    expect(code(board, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 5 })).toBe('question_not_found');
    expect(code(board, { type: 'pick', at: 2, themeIndex: 9, questionIndex: 0 })).toBe('question_not_found');
  });

  it('сыгранный вопрос → question_played', () => {
    const state = run(
      inQuestion(),
      { type: 'reveal', at: 3 },
      { type: 'next', at: 4 },
    );
    expect(state.phase.kind).toBe('board');
    expect(state.game?.played).toEqual(['0:0']);
    expect(code(state, { type: 'pick', at: 5, themeIndex: 0, questionIndex: 0 })).toBe('question_played');
  });

  it('pick не на табло → wrong_phase; в лобби → not_playing', () => {
    expect(code(started(), { type: 'pick', at: 1, themeIndex: 0, questionIndex: 0 })).toBe('wrong_phase');
    expect(code(lobbyWith(1), { type: 'pick', at: 1, themeIndex: 0, questionIndex: 0 })).toBe('not_playing');
  });

  it('next в неподходящей фазе → wrong_phase', () => {
    expect(code(inQuestion(), { type: 'next', at: 3 })).toBe('wrong_phase');
    expect(code(lobbyWith(1), { type: 'next', at: 3 })).toBe('not_playing');
  });
});

describe('кнопка', () => {
  it('openButtons: reading → open; повторно → wrong_phase', () => {
    const state = opened();
    expect(state.phase).toMatchObject({ kind: 'question', step: { kind: 'open', openedAt: 1000, buzzes: [] } });
    expect(code(state, { type: 'openButtons', at: 1001 })).toBe('wrong_phase');
    expect(code(started(), { type: 'openButtons', at: 1 })).toBe('wrong_phase');
    expect(code(lobbyWith(1), { type: 'openButtons', at: 1 })).toBe('not_playing');
  });

  it('нажатие до открытия — фальстарт, первая запись остаётся', () => {
    let state = run(inQuestion(), { type: 'buzz', at: 100, playerId: 'p2' });
    const again = must(reduce(state, { type: 'buzz', at: 200, playerId: 'p2' }));
    expect(again).toBe(state);
    state = run(state, { type: 'openButtons', at: 1000 });
    expect(state.phase).toMatchObject({ step: { falseStarts: { p2: 100 } } });
  });

  it('фальстартивший: штраф FALSE_START_PENALTY_MS после открытия, потом можно', () => {
    const state = run(inQuestion(), { type: 'buzz', at: 100, playerId: 'p2' }, { type: 'openButtons', at: 1000 });
    expect(code(state, { type: 'buzz', at: 1000 + FALSE_START_PENALTY_MS - 1, playerId: 'p2' })).toBe('false_start');
    const ok = run(state, { type: 'buzz', at: 1000 + FALSE_START_PENALTY_MS, playerId: 'p2' });
    expect(ok.phase).toMatchObject({ step: { buzzes: [{ playerId: 'p2', at: 2000 }] } });
  });

  it('повторное нажатие → cannot_buzz; неизвестный игрок → player_not_found', () => {
    const state = run(opened(), { type: 'buzz', at: 1100, playerId: 'p1' });
    expect(code(state, { type: 'buzz', at: 1101, playerId: 'p1' })).toBe('cannot_buzz');
    expect(code(state, { type: 'buzz', at: 1101, playerId: 'zzz' })).toBe('player_not_found');
  });

  it('buzz вне вопроса и на reveal → wrong_phase', () => {
    expect(code(started(), { type: 'buzz', at: 1, playerId: 'p1' })).toBe('wrong_phase');
    expect(code(lobbyWith(1), { type: 'buzz', at: 1, playerId: 'p1' })).toBe('wrong_phase');
    const revealed = run(inQuestion(), { type: 'reveal', at: 5 });
    expect(code(revealed, { type: 'buzz', at: 6, playerId: 'p1' })).toBe('wrong_phase');
  });

  it('timeout до конца окна возвращает ту же ссылку', () => {
    const state = run(opened(), { type: 'buzz', at: 1100, playerId: 'p1' });
    const result = must(reduce(state, { type: 'timeout', at: 1100 + BUZZ_WINDOW_MS - 1, random: 0 }));
    expect(result).toBe(state);
  });

  it('timeout без таймера (лобби, табло, answering) — та же ссылка', () => {
    for (const state of [lobbyWith(1), started()]) {
      expect(must(reduce(state, { type: 'timeout', at: 99999, random: 0 }))).toBe(state);
    }
  });

  it('окно: победитель среди нажавших в окне выбирается random; опоздавший не участвует', () => {
    const base = run(
      opened(),
      { type: 'buzz', at: 1100, playerId: 'p1' },
      { type: 'buzz', at: 1100 + BUZZ_WINDOW_MS, playerId: 'p2' },
      { type: 'buzz', at: 1100 + BUZZ_WINDOW_MS + 1, playerId: 'p3' },
    );
    const at = 1100 + BUZZ_WINDOW_MS + 5;
    const first = run(base, { type: 'timeout', at, random: 0 });
    const second = run(base, { type: 'timeout', at, random: 0.99 });
    expect(first.phase).toMatchObject({ step: { kind: 'answering', playerId: 'p1', startedAt: at } });
    expect(second.phase).toMatchObject({ step: { kind: 'answering', playerId: 'p2' } });
  });

  it('одиночное нажатие выигрывает по окончании окна', () => {
    const state = run(opened(), { type: 'buzz', at: 1100, playerId: 'p3' }, { type: 'timeout', at: 1130, random: 0.7 });
    expect(state.phase).toMatchObject({ step: { kind: 'answering', playerId: 'p3', startedAt: 1130 } });
  });

  it('опоздавшие записываются во время ответа; повтор и исключённый → cannot_buzz', () => {
    const state = run(
      opened(),
      { type: 'buzz', at: 1100, playerId: 'p1' },
      { type: 'timeout', at: 1130, random: 0 },
      { type: 'buzz', at: 1220, playerId: 'p2' },
    );
    expect(state.phase).toMatchObject({
      step: {
        kind: 'answering',
        buzzes: [
          { playerId: 'p1', at: 1100 },
          { playerId: 'p2', at: 1220 },
        ],
      },
    });
    expect(code(state, { type: 'buzz', at: 1300, playerId: 'p2' })).toBe('cannot_buzz');
    expect(code(state, { type: 'buzz', at: 1300, playerId: 'p1' })).toBe('cannot_buzz');
  });

  it('конец отсчёта оставляет кнопки открытыми и снимает дедлайн', () => {
    const state = opened();
    expect(must(reduce(state, { type: 'timeout', at: 1000 + BUZZ_TIMEOUT_MS - 1, random: 0 }))).toBe(state);
    const expired = run(state, { type: 'timeout', at: 1000 + BUZZ_TIMEOUT_MS, random: 0 });
    expect(expired.phase).toMatchObject({ kind: 'question', step: { kind: 'open', buzzTimedOut: true } });
    expect(expired.players.every((p) => p.score === 0)).toBe(true);
    expect(nextDeadline(expired)).toBeNull();
    expect(must(reduce(expired, { type: 'timeout', at: 2000 + BUZZ_TIMEOUT_MS, random: 0 }))).toBe(expired);
  });

  it('nextDeadline: окно, тайм-аут, иначе null', () => {
    expect(nextDeadline(lobbyWith(1))).toBeNull();
    expect(nextDeadline(inQuestion())).toBeNull();
    expect(nextDeadline(opened())).toEqual({ at: 1000 + BUZZ_TIMEOUT_MS });
    const buzzed = run(opened(), { type: 'buzz', at: 1100, playerId: 'p1' });
    expect(nextDeadline(buzzed)).toEqual({ at: 1100 + BUZZ_WINDOW_MS });
    expect(nextDeadline(run(buzzed, { type: 'timeout', at: 1200, random: 0 }))).toBeNull();
  });
});

describe('judge', () => {
  const answering = () =>
    run(opened(), { type: 'buzz', at: 1100, playerId: 'p2' }, { type: 'timeout', at: 1130, random: 0 });

  it('верно: +цена, ход отвечавшему, stats, awaitReveal', () => {
    const state = run(answering(), { type: 'judge', at: 2000, correct: true });
    expect(score(state, 'p2')).toBe(100);
    expect(state.game?.chooserId).toBe('p2');
    expect(state.game?.stats.p2).toEqual({ correct: 1, wrong: 0 });
    expect(state.phase).toMatchObject({ step: { kind: 'awaitReveal', reason: 'correct' } });
  });

  it('неверно: −цена, игрок исключён, кнопки снова открыты с новым openedAt', () => {
    const state = run(answering(), { type: 'judge', at: 2000, correct: false });
    expect(score(state, 'p2')).toBe(-100);
    expect(state.game?.stats.p2).toEqual({ correct: 0, wrong: 1 });
    expect(state.game?.chooserId).toBe('p1');
    expect(state.phase).toMatchObject({
      excluded: ['p2'],
      step: { kind: 'open', openedAt: 2000, buzzes: [], falseStarts: {} },
    });
    expect(code(state, { type: 'buzz', at: 2100, playerId: 'p2' })).toBe('cannot_buzz');
    const next = run(state, { type: 'buzz', at: 2100, playerId: 'p1' });
    expect(next.phase).toMatchObject({ step: { buzzes: [{ playerId: 'p1' }] } });
  });

  it('все ошиблись → awaitReveal allWrong', () => {
    let state = run(inQuestion(2), { type: 'openButtons', at: 1000 });
    state = run(
      state,
      { type: 'buzz', at: 1100, playerId: 'p1' },
      { type: 'timeout', at: 1200, random: 0 },
      { type: 'judge', at: 1300, correct: false },
      { type: 'buzz', at: 1400, playerId: 'p2' },
      { type: 'timeout', at: 1500, random: 0 },
      { type: 'judge', at: 1600, correct: false },
    );
    expect(state.phase).toMatchObject({ excluded: ['p1', 'p2'], step: { kind: 'awaitReveal', reason: 'allWrong' } });
    expect(state.players.map((p) => p.score)).toEqual([-100, -100]);
  });

  it('вне answering → wrong_phase', () => {
    expect(code(opened(), { type: 'judge', at: 1, correct: true })).toBe('wrong_phase');
    expect(code(started(), { type: 'judge', at: 1, correct: true })).toBe('wrong_phase');
    expect(code(lobbyWith(1), { type: 'judge', at: 1, correct: true })).toBe('not_playing');
  });

  it('игрок, вошедший в игру позже, считается в stats по умолчанию', () => {
    let state = run(inQuestion(1), { type: 'playerJoin', at: 3, playerId: 'late', name: 'Поздний' });
    state = run(
      state,
      { type: 'openButtons', at: 1000 },
      { type: 'buzz', at: 1100, playerId: 'late' },
      { type: 'timeout', at: 1200, random: 0 },
      { type: 'judge', at: 1300, correct: true },
    );
    expect(state.game?.stats.late).toEqual({ correct: 1, wrong: 0 });
  });
});

describe('reveal / adjustScore / skipRound', () => {
  it('reveal из reading, open, answering; очки не меняются; из reveal → wrong_phase', () => {
    for (const state of [inQuestion(), opened()]) {
      const revealed = run(state, { type: 'reveal', at: 5000 });
      expect(revealed.phase).toMatchObject({ step: { kind: 'reveal' } });
      expect(code(revealed, { type: 'reveal', at: 5001 })).toBe('wrong_phase');
    }
    expect(code(started(), { type: 'reveal', at: 1 })).toBe('wrong_phase');
    expect(code(lobbyWith(1), { type: 'reveal', at: 1 })).toBe('not_playing');
  });

  it('adjustScore: абсолютное значение; неизвестный игрок; лобби', () => {
    const state = run(started(), { type: 'adjustScore', at: 1, playerId: 'p1', score: -50 });
    expect(score(state, 'p1')).toBe(-50);
    expect(code(state, { type: 'adjustScore', at: 1, playerId: 'x', score: 1 })).toBe('player_not_found');
    expect(code(lobbyWith(1), { type: 'adjustScore', at: 1, playerId: 'p1', score: 1 })).toBe('not_playing');
  });

  it('skipRound пропускает финал и пустой раунд, затем finished', () => {
    const first = run(started(), { type: 'skipRound', at: 1 });
    expect(first.phase).toEqual({ kind: 'roundIntro' });
    expect(first.game?.roundIndex).toBe(3);
    expect(first.game?.played).toEqual([]);
    const last = run(first, { type: 'skipRound', at: 2 });
    expect(last.phase).toEqual({ kind: 'finished' });
    expect(code(last, { type: 'skipRound', at: 3 })).toBe('wrong_phase');
    expect(code(lobbyWith(1), { type: 'skipRound', at: 3 })).toBe('not_playing');
  });

  it('skipRound из вопроса', () => {
    expect(run(inQuestion(), { type: 'skipRound', at: 9 }).phase).toEqual({ kind: 'roundIntro' });
  });
});

describe('finishGame', () => {
  const finish = { type: 'finishGame', at: 10_000 } as const;

  it('показывает итоги с текущим счётом и статистикой, а отмена возвращает табло', () => {
    const board = run(opened(),
      { type: 'buzz', at: 1100, playerId: 'p1' },
      { type: 'timeout', at: 1200, random: 0 },
      { type: 'judge', at: 1300, correct: true },
      { type: 'reveal', at: 1400 },
      { type: 'next', at: 1500 },
    );
    const finished = run(board, finish);
    expect(finished.phase).toEqual({ kind: 'finished' });
    expect(finished.players).toEqual(board.players);
    expect(score(finished, 'p1')).toBe(100);
    expect(finished.game?.stats.p1).toEqual({ correct: 1, wrong: 0 });
    expect(run(finished, { type: 'undo', at: 11_000 })).toEqual(board);
    expect(code(finished, finish)).toBe('wrong_phase');
    expect(code(lobbyWith(1), finish)).toBe('not_playing');
  });

  it('заканчивает раунд с открытыми кнопками и снимает дедлайн', () => {
    const question = opened();
    expect(nextDeadline(question)).not.toBeNull();
    const finished = run(question, finish);
    expect(finished.phase).toEqual({ kind: 'finished' });
    expect(nextDeadline(finished)).toBeNull();
  });

  it('завершает финал со ставками, сохраняя текущие очки', () => {
    const pack = samplePack();
    const final = run(lobbyWith(1),
      { type: 'startGame', at: 0, pack: { ...pack, rounds: pack.rounds.slice(0, 2) }, random: 0 },
      { type: 'adjustScore', at: 1, playerId: 'p1', score: 300 },
      { type: 'skipRound', at: 2 },
      { type: 'finalStake', at: 3, playerId: 'p1', amount: 200 },
    );
    expect(final.phase).toMatchObject({ kind: 'final', stakes: { p1: 200 } });
    const finished = run(final, finish);
    expect(finished.phase).toEqual({ kind: 'finished' });
    expect(score(finished, 'p1')).toBe(300);
    expect(nextDeadline(finished)).toBeNull();
  });
});

describe('полный проход', () => {
  it('сыграть раунд 1 → раунд 2 → finished', () => {
    let state = run(started(2), { type: 'next', at: 1 });
    const cells: [number, number][] = [
      [0, 0],
      [0, 1],
      [1, 0],
    ];
    for (const [t, q] of cells) {
      expect(state.phase.kind).toBe('board');
      state = run(state, { type: 'pick', at: 2, themeIndex: t, questionIndex: q }, { type: 'reveal', at: 3 }, { type: 'next', at: 4 });
    }
    expect(state.phase).toEqual({ kind: 'roundIntro' });
    expect(state.game?.roundIndex).toBe(3);
    expect(state.game?.played).toEqual([]);
    state = run(
      state,
      { type: 'next', at: 5 },
      { type: 'pick', at: 6, themeIndex: 0, questionIndex: 0 },
      { type: 'reveal', at: 7 },
      { type: 'next', at: 8 },
    );
    expect(state.phase).toEqual({ kind: 'finished' });
  });
});

describe('undo', () => {
  it('нечего отменять; в лобби → not_playing', () => {
    expect(code(started(), { type: 'undo', at: 1 })).toBe('nothing_to_undo');
    expect(code(lobbyWith(1), { type: 'undo', at: 1 })).toBe('not_playing');
  });

  it('откатывает неверный вердикт к answering вместе со счётом и stats', () => {
    const answering = run(opened(), { type: 'buzz', at: 1100, playerId: 'p2' }, { type: 'timeout', at: 1130, random: 0 });
    const judged = run(answering, { type: 'judge', at: 2000, correct: false });
    const undone = run(judged, { type: 'undo', at: 2500 });
    expect(undone.phase).toEqual(answering.phase);
    expect(undone.players).toEqual(answering.players);
    expect(undone.game?.stats).toEqual(answering.game?.stats);
    expect(undone.game?.chooserId).toBe('p1');
  });

  it('откат шага open пересчитывает openedAt и сбрасывает нажатия', () => {
    const state = run(opened(), { type: 'buzz', at: 1100, playerId: 'p1' }, { type: 'reveal', at: 1105 });
    const undone = run(state, { type: 'undo', at: 9000 });
    expect(undone.phase).toMatchObject({ step: { kind: 'open', openedAt: 9000, buzzes: [] } });
    expect(nextDeadline(undone)).toEqual({ at: 9000 + BUZZ_TIMEOUT_MS });
  });

  it('откат next возвращает played, adjustScore — счёт; вошедшие позже сохраняются', () => {
    let state = run(inQuestion(), { type: 'reveal', at: 3 }, { type: 'next', at: 4 });
    state = run(state, { type: 'playerJoin', at: 5, playerId: 'late', name: 'Поздний' });
    state = run(state, { type: 'adjustScore', at: 6, playerId: 'late', score: 40 });
    state = run(state, { type: 'undo', at: 7 });
    expect(score(state, 'late')).toBe(0);
    state = run(state, { type: 'undo', at: 8 });
    expect(state.phase).toMatchObject({ step: { kind: 'reveal' } });
    expect(state.game?.played).toEqual([]);
    expect(state.players.map((p) => p.id)).toContain('late');
  });

  it('откат pick и openButtons; buzz и timeout в историю не попадают', () => {
    const state = opened();
    expect(state.game?.history).toHaveLength(3);
    const buzzed = run(state, { type: 'buzz', at: 1100, playerId: 'p1' }, { type: 'timeout', at: 1200, random: 0 });
    expect(buzzed.game?.history).toHaveLength(3);
    const undone = run(buzzed, { type: 'undo', at: 1300 });
    expect(undone.phase).toMatchObject({ step: { kind: 'reading' } });
  });

  it('история ограничена UNDO_HISTORY_DEPTH и не содержит pack', () => {
    let state = started();
    for (let i = 0; i < UNDO_HISTORY_DEPTH + 10; i++) {
      state = run(state, { type: 'adjustScore', at: i, playerId: 'p1', score: i });
    }
    expect(state.game?.history).toHaveLength(UNDO_HISTORY_DEPTH);
    expect(JSON.stringify(state.game?.history)).not.toContain('formatVersion');
    expect(state.game?.history[0]).not.toHaveProperty('pack');
  });
});

describe('сериализация', () => {
  it('читает сохранения до появления solo, включая вопросы в истории отмены', () => {
    const state = opened();
    const legacy = JSON.stringify(state, (key, value: unknown) => key === 'solo' ? undefined : value);
    expect(State.parse(JSON.parse(legacy))).toEqual(state);
  });

  it('State переживает JSON-круг и валидируется схемой в игре', () => {
    const state = run(opened(), { type: 'buzz', at: 1100, playerId: 'p1' });
    expect(State.parse(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('действия startGame и timeout валидируются, random вне [0,1) отклоняется', () => {
    expect(Action.safeParse({ type: 'timeout', at: 1, random: 0.5 }).success).toBe(true);
    expect(Action.safeParse({ type: 'timeout', at: 1, random: 1 }).success).toBe(false);
    expect(Action.safeParse({ type: 'startGame', at: 1, pack: samplePack(), random: 0 }).success).toBe(true);
  });
});

describe('правки ревью', () => {
  it('принимает нажатие, пришедшее после дедлайна раньше обработки таймера', () => {
    const state = opened();
    const at = 1000 + BUZZ_TIMEOUT_MS;
    const buzzed = run(state, { type: 'buzz', at, playerId: 'p1' });
    expect(buzzed.phase).toMatchObject({ step: { kind: 'open', buzzTimedOut: true, buzzes: [{ playerId: 'p1', at }] } });
    expect(nextDeadline(buzzed)).toEqual({ at: at + BUZZ_WINDOW_MS });
  });

  it('undo в open сбрасывает falseStarts', () => {
    const state = run(
      inQuestion(),
      { type: 'buzz', at: 100, playerId: 'p2' },
      { type: 'openButtons', at: 1000 },
      { type: 'reveal', at: 1500 },
    );
    const undone = run(state, { type: 'undo', at: 9000 });
    expect(undone.phase).toMatchObject({ step: { kind: 'open', openedAt: 9000, falseStarts: {}, buzzes: [] } });
  });

});

describe('results вопроса', () => {
  const answered = (correct: boolean) => run(opened(), { type: 'buzz', at: 1100, playerId: 'p1' },
    { type: 'timeout', at: 7000, random: 0 }, { type: 'judge', at: 7100, correct });

  it('judge пишет верно/неверно с дельтой по порядку, новый вопрос пустой, undo откатывает, adjustScore не пишет', () => {
    const wrong = answered(false);
    expect(wrong.phase).toMatchObject({ results: [{ playerId: 'p1', correct: false, delta: -100 }] });
    const second = run(wrong, { type: 'buzz', at: 7200, playerId: 'p2' }, { type: 'timeout', at: 13000, random: 0 },
      { type: 'judge', at: 13100, correct: true });
    expect(second.phase).toMatchObject({ results: [
      { playerId: 'p1', correct: false, delta: -100 }, { playerId: 'p2', correct: true, delta: 100 },
    ] });
    const undone = run(second, { type: 'undo', at: 14000 });
    expect(undone.phase).toMatchObject({ results: [{ playerId: 'p1', correct: false, delta: -100 }] });
    expect(run(undone, { type: 'undo', at: 14001 }).phase).toMatchObject({ results: [] });
    const adjusted = run(second, { type: 'adjustScore', playerId: 'p3', score: 50, at: 14000 });
    expect(adjusted.phase).toMatchObject({ results: (second.phase as { results: unknown[] }).results });
    const nextQuestion = run(second, { type: 'reveal', at: 13900 }, { type: 'next', at: 14000 }, { type: 'pick', at: 14001, themeIndex: 0, questionIndex: 1 });
    expect(nextQuestion.phase).toMatchObject({ results: [] });
  });
});

describe('выбирающий: новый раунд и setChooser', () => {
  const twoRounds = {
    ...samplePack(),
    rounds: [
      { name: 'Р1', kind: 'standard' as const, themes: [{ name: 'А', questions: [question(100, 'Q1')] }] },
      { name: 'Р2', kind: 'standard' as const, themes: [{ name: 'Б', questions: [question(200, 'Q2')] }] },
    ],
  };
  const round1 = (count = 3) => run(lobbyWith(count), { type: 'startGame', at: 0, pack: twoRounds, random: 0 }, { type: 'next', at: 1 });
  const code = (state: State, action: Action) => {
    const result = reduce(state, action);
    return result.ok ? 'ok' : result.error.code;
  };

  it('во втором раунде выбирает игрок с наименьшим счётом', () => {
    const state = run(round1(), { type: 'adjustScore', at: 2, playerId: 'p1', score: 500 }, { type: 'adjustScore', at: 2, playerId: 'p3', score: -100 },
      { type: 'skipRound', at: 3, random: 0 });
    expect(state.phase.kind).toBe('roundIntro');
    expect(state.game?.chooserId).toBe('p3');
  });

  it('при равенстве выбор зависит от random; переход по next тоже выбирает', () => {
    const tied = run(round1(), { type: 'adjustScore', at: 2, playerId: 'p1', score: 500 });
    expect(run(tied, { type: 'skipRound', at: 3, random: 0 }).game?.chooserId).toBe('p2');
    expect(run(tied, { type: 'skipRound', at: 3, random: 0.99 }).game?.chooserId).toBe('p3');
    const viaNext = run(tied, { type: 'pick', at: 4, themeIndex: 0, questionIndex: 0 }, { type: 'reveal', at: 5 }, { type: 'next', at: 6, random: 0.99 });
    expect(viaNext.phase.kind).toBe('roundIntro');
    expect(viaNext.game?.chooserId).toBe('p3');
  });

  it('первый раунд — случайный при старте; undo возвращает прежнего выбирающего', () => {
    expect(round1().game?.chooserId).toBe('p1');
    const state = run(round1(), { type: 'adjustScore', at: 2, playerId: 'p1', score: 500 }, { type: 'skipRound', at: 3, random: 0 });
    expect(run(state, { type: 'undo', at: 4 }).game?.chooserId).toBe('p1');
  });

  it('setChooser меняет ход в игре и отменяется', () => {
    const state = run(round1(), { type: 'setChooser', at: 2, playerId: 'p2' });
    expect(state.game?.chooserId).toBe('p2');
    expect(state.phase.kind).toBe('board');
    expect(run(state, { type: 'undo', at: 3 }).game?.chooserId).toBe('p1');
  });

  it('setChooser: ошибки', () => {
    expect(code(round1(), { type: 'setChooser', at: 2, playerId: 'nobody' })).toBe('player_not_found');
    expect(code(lobbyWith(2), { type: 'setChooser', at: 2, playerId: 'p1' })).toBe('not_playing');
    const finished = run(round1(), { type: 'finishGame', at: 2 });
    expect(code(finished, { type: 'setChooser', at: 3, playerId: 'p1' })).toBe('wrong_phase');
  });
});
