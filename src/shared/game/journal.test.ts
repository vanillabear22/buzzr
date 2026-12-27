import { describe, expect, it } from 'vitest';
import type { Pack } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { reduce } from './reduce.ts';
import { gameResult, gameSummary, type GameRecord } from './record.ts';
import { State } from './state.ts';
import { lobbyWith, must, question, run } from './testing.ts';
import { toHostView, toPlayerView, toScreenView } from './views.ts';

/** Раунд 0: тема «Т» с одним вопросом за 100. Раунд 1: финал из одной темы «Ф». */
const pack: Pack = {
  formatVersion: 1, name: 'Пакет', authors: [], sources: [], tags: [],
  rounds: [
    { name: 'Р1', kind: 'standard', themes: [{ name: 'Т', questions: [question(100, 'Q')] }] },
    { name: 'Финал', kind: 'final', themes: [{ name: 'Ф', questions: [question(0, 'F')] }] },
  ],
};

const code = (state: State, action: Action) => {
  const result = reduce(state, action);
  return result.ok ? null : result.error.code;
};

/** Вопрос раунда 0, отвечает p1. */
function answering(players = 2): State {
  return run(lobbyWith(players),
    { type: 'startGame', at: 5, pack, random: 0, gameId: 'g1' },
    { type: 'next', at: 10 }, { type: 'pick', at: 11, themeIndex: 0, questionIndex: 0 },
    { type: 'openButtons', at: 12 }, { type: 'buzz', at: 13, playerId: 'p1' }, { type: 'timeout', at: 500, random: 0 });
}

/** p1 ответил верно, раунд кончился, финал (участвует только p1). */
function inFinal(): State {
  return run(answering(), { type: 'judge', at: 600, correct: true }, { type: 'next', at: 602 });
}

/** Законченная партия: финал сыгран до конца. */
function finished(): State {
  return run(inFinal(),
    { type: 'groupStake', at: 603, playerId: 'p1', amount: 40 },
    { type: 'groupAnswer', at: 604, playerId: 'p1', text: ' Текст ' },
    { type: 'groupJudge', at: 605, playerId: 'p1', correct: true },
    { type: 'next', at: 606 }, { type: 'next', at: 607 });
}

describe('введённое имя', () => {
  it('суффикс уникальности попадает только в имя на экране', () => {
    const state = run(lobbyWith(0), { type: 'playerJoin', at: 0, playerId: 'a', name: 'Аня' },
      { type: 'playerJoin', at: 0, playerId: 'b', name: 'аня' });
    expect(state.players[1]).toMatchObject({ name: 'аня 2', enteredName: 'аня' });
  });

  it('сохранённая комната без введённого имени читается, в итоги идёт имя на экране', () => {
    const saved = JSON.parse(JSON.stringify(finished())) as { players: Record<string, unknown>[] };
    for (const player of saved.players) delete player.enteredName;
    const state = State.parse(saved);
    expect(gameResult(state)?.players[0]).toMatchObject({ name: 'Игрок1', enteredName: 'Игрок1' });
  });
});

describe('конец игры', () => {
  it('досрочный конец отмечен, время конца записано', () => {
    const state = run(answering(), { type: 'finishGame', at: 700 });
    expect(state.phase).toEqual({ kind: 'finished', early: true });
    expect(state.game?.finishedAt).toBe(700);
  });

  it('конец финала — законченная партия', () => {
    const state = finished();
    expect(state.phase).toEqual({ kind: 'finished' });
    expect(state.game).toMatchObject({ id: 'g1', startedAt: 5, finishedAt: 607 });
  });

  it('конец последнего раунда без финала — законченная партия', () => {
    // у всех счёт не выше нуля: финала нет, пропуск последнего раунда ведёт в итоги
    const end = run(answering(), { type: 'judge', at: 600, correct: false }, { type: 'skipRound', at: 650 });
    expect(end.phase).toEqual({ kind: 'finished' });
    expect(end.game?.finishedAt).toBe(650);
  });
});

describe('лог ответов', () => {
  it('ошибка и верный ответ в одном вопросе — две записи по порядку', () => {
    const state = run(answering(),
      { type: 'judge', at: 600, correct: false },
      { type: 'buzz', at: 610, playerId: 'p2' }, { type: 'timeout', at: 1000, random: 0 },
      { type: 'judge', at: 1100, correct: true });
    expect(state.game?.answers).toEqual([
      { playerId: 'p1', round: 0, theme: 'Т', price: 100, cell: { theme: 0, question: 0 }, correct: false, delta: -100 },
      { playerId: 'p2', round: 0, theme: 'Т', price: 100, cell: { theme: 0, question: 0 }, correct: true, delta: 100 },
    ]);
  });

  it('отмена убирает запись, правка счёта в лог не пишет', () => {
    const judged = run(answering(), { type: 'judge', at: 600, correct: true });
    expect(run(judged, { type: 'undo', at: 601 }).game?.answers).toEqual([]);
    const adjusted = run(judged, { type: 'adjustScore', at: 601, playerId: 'p2', score: 999 });
    expect(adjusted.game?.answers).toHaveLength(1);
    expect(run(adjusted, { type: 'undo', at: 602 }).game?.answers).toHaveLength(1);
  });

  it('снимок старой версии без длины лога отмену не ломает', () => {
    const judged = run(answering(), { type: 'judge', at: 600, correct: true });
    const game = judged.game!;
    const history = game.history.map((snapshot) => {
      const old = { ...snapshot };
      delete old.answers;
      return old;
    });
    const old = { ...judged, game: { ...game, history } };
    expect(run(old, { type: 'undo', at: 601 }).game?.answers).toHaveLength(1);
  });

  it('финал пишет ставку и введённый текст', () => {
    expect(finished().game?.answers.at(-1)).toEqual(
      { playerId: 'p1', round: 1, theme: 'Ф', price: 0, cell: { theme: 0, question: 0 }, correct: true, delta: 40, final: true, text: 'Текст' });
  });
});

describe('оценка', () => {
  it('ведущий и игроки голосуют отдельно, повторный голос заменяет прежний', () => {
    const state = run(finished(),
      { type: 'rate', at: 700, stars: 3 }, { type: 'rate', at: 701, by: 'p1', stars: 5 },
      { type: 'rate', at: 702, by: 'p1', stars: 4 }, { type: 'rate', at: 703, stars: 2 });
    expect(state.game).toMatchObject({ hostRating: 2, ratings: { p1: 4 } });
  });

  it('вне итогов и после досрочного конца — wrong_phase; чужой id — player_not_found', () => {
    expect(code(answering(), { type: 'rate', at: 700, stars: 3 })).toBe('wrong_phase');
    expect(code(run(answering(), { type: 'finishGame', at: 700 }), { type: 'rate', at: 701, by: 'p1', stars: 3 })).toBe('wrong_phase');
    expect(code(finished(), { type: 'rate', at: 700, by: 'nobody', stars: 3 })).toBe('player_not_found');
  });

  it('«Сыграть ещё» начинает без оценок', () => {
    const again = run(finished(), { type: 'rate', at: 700, stars: 3 }, { type: 'resetToLobby', at: 701 },
      { type: 'selectPack', at: 702, pack: { id: 'pk', name: 'Пакет' } },
      { type: 'startGame', at: 703, pack, random: 0, gameId: 'g2' });
    expect(again.game).toMatchObject({ hostRating: null, ratings: {}, answers: [] });
  });
});

describe('gameResult', () => {
  it('null вне итогов и после досрочного конца', () => {
    expect(gameResult(answering())).toBeNull();
    expect(gameResult(run(answering(), { type: 'finishGame', at: 700 }))).toBeNull();
  });

  it('файл законченной партии: участники без удалённых, лог и все оценки', () => {
    let state = run(finished(), { type: 'rate', at: 700, stars: 3 }, { type: 'rate', at: 701, by: 'p1', stars: 5 });
    state = run(state, { type: 'setConnected', at: 702, id: 'p2', connected: false }, { type: 'removePlayer', at: 703, playerId: 'p2' });
    expect(gameResult(state)).toEqual({
      formatVersion: 1, id: 'g1', packId: 'pk', packName: 'Пакет', rounds: 2, questions: 2,
      startedAt: new Date(5).toISOString(), finishedAt: new Date(607).toISOString(),
      players: [{ id: 'p1', name: 'Игрок1', enteredName: 'Игрок1', color: 0, score: 140, correct: 2, wrong: 0 }],
      answers: state.game?.answers, ratings: [3, 5],
    });
  });

  it('комната старой версии без id партии в историю не пишется', () => {
    const state = finished();
    expect(gameResult({ ...state, game: { ...state.game!, id: '' } })).toBeNull();
  });
});

describe('gameSummary', () => {
  const player = (id: string, score: number, correct: number, wrong: number) =>
    ({ id, name: id, enteredName: id, color: 0, score, correct, wrong });
  const answer = (playerId: string, correct: boolean, delta: number) => ({ playerId, round: 0, theme: 'Т', price: 100, correct, delta });
  const record: GameRecord = {
    formatVersion: 1, id: 'g1', packId: 'pk', packName: 'Пакет', rounds: 2, questions: 3,
    startedAt: new Date(5).toISOString(), finishedAt: new Date(607).toISOString(),
    // у p1 счёт до финала поправлен вручную: 100 → 500, в логе этого нет
    players: [player('p1', 0, 1, 1), player('p2', 400, 1, 1), player('p3', -100, 0, 1)],
    answers: [
      answer('p1', true, 100), answer('p2', false, -100), answer('p3', false, -100),
      { ...answer('p1', false, -500), final: true }, { ...answer('p2', true, 500), final: true },
    ],
    ratings: [4],
  };

  it('счёт и ответы до финала; лога в сводке нет', () => {
    const summary = gameSummary(record);
    expect(summary).not.toHaveProperty('answers');
    expect(summary.players).toEqual([
      { ...player('p1', 0, 1, 0), scoreBeforeFinal: 500 },
      { ...player('p2', 400, 0, 1), scoreBeforeFinal: -100 },
      { ...player('p3', -100, 0, 1), scoreBeforeFinal: -100 },
    ]);
  });

  it('без финала счёт до финала равен итоговому', () => {
    const summary = gameSummary({ ...record, answers: record.answers.filter((entry) => !entry.final) });
    expect(summary.players.map((entry) => entry.scoreBeforeFinal)).toEqual([0, 400, -100]);
    expect(summary.players.map(({ correct, wrong }) => [correct, wrong])).toEqual([[1, 1], [1, 1], [0, 1]]);
  });
});

describe('оценка во view', () => {
  it('ведущий видит свой голос, число и среднюю; игрок — только свой; экран — ничего', () => {
    const state = run(finished(), { type: 'rate', at: 700, stars: 2 }, { type: 'rate', at: 701, by: 'p1', stars: 5 });
    expect(toHostView(state, 0).rating).toEqual({ mine: 2, count: 2, average: 3.5 });
    expect(toPlayerView(state, 'p1', 0)?.rating).toEqual({ mine: 5 });
    expect(toPlayerView(state, 'p2', 0)?.rating).toEqual({ mine: null });
    expect(JSON.stringify(toScreenView(state, 0))).not.toContain('rating');
  });

  it('вне итогов и после досрочного конца оценки во view нет', () => {
    const early = must(reduce(answering(), { type: 'finishGame', at: 700 }));
    expect(toHostView(early, 0).rating).toBeNull();
    expect(toPlayerView(early, 'p1', 0)?.rating).toBeNull();
    expect(toHostView(answering(), 0).rating).toBeNull();
  });
});
