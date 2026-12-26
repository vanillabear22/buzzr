import { describe, expect, it } from 'vitest';
import type { Question } from '../pack/index.ts';
import { reduce } from './reduce.ts';
import { lobbyWith, question, run, samplePack } from './testing.ts';
import { nextDeadline } from './timers.ts';
import { HostView, PlayerView, ScreenView, toHostView, toPlayerView, toScreenView } from './views.ts';
import type { Action } from './actions.ts';
import { DEFAULT_SETTINGS, type State } from './state.ts';

const STAKE_TURN_MS = DEFAULT_SETTINGS.stakeSec * 1000;
const FINAL_REMOVE_MS = DEFAULT_SETTINGS.finalRemoveSec * 1000;
const FINAL_STAKE_MS = DEFAULT_SETTINGS.finalStakeSec * 1000;
const FINAL_ANSWER_MS = DEFAULT_SETTINGS.finalAnswerSec * 1000;

function playing(extra: Partial<Question>, scores = [100, 400, 800]) {
  const ordinary = { kind: 'standard' as const, name: 'Раунд', themes: [{ name: 'Ячейка', questions: [question(100, 'Скрытый текст', extra)] }] };
  const final = { kind: 'final' as const, name: 'Финал', themes: ['А', 'Б', 'В'].map(name => ({
    name, questions: [question(0, 'Сюжет', { content: [{ kind: 'image', src: 'Images/f.jpg', placement: 'screen', waitForFinish: true },
      { kind: 'text', placement: 'screen', text: 'Сюжет' }], answers: ['Эталон'] })],
  })) };
  let s = run(lobbyWith(scores.length), { type: 'startGame', at: 0, random: 0, pack: { ...samplePack(), rounds: [ordinary, final] } });
  scores.forEach((score, i) => { s = run(s, { type: 'adjustScore', playerId: 'p' + (i + 1), score, at: 0 }); });
  return run(s, { type: 'next', at: 1 }, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 });
}
const reject = (s: State, a: Action, code: string) => expect(reduce(s, a)).toMatchObject({ ok: false, error: { code } });
const clock = (at: number): Action => ({ type: 'timeout', at, random: 0.9 });
const points = (s: State) => s.players.map(p => p.score);

describe('кот в мешке', () => {
  it.each(['secret', 'secretPublicPrice', 'secretNoQuestion'] as const)('%s: скрытие, передача, выбор цены и расчёт', type => {
    let s = playing({ type, theme: 'Настоящая тема', priceRange: { min: 20, max: 95, step: 20 } });
    const pub = toScreenView(s, 2).phase;
    expect(pub).toMatchObject({ kind: 'question', content: [], secret: { theme: type === 'secretPublicPrice' ? 'Настоящая тема' : null } });
    for (const v of [pub, toPlayerView(s, 'p1', 2)]) {
      expect(JSON.stringify(v)).not.toContain('Скрытый текст');
      if (type !== 'secretPublicPrice') expect(JSON.stringify(v)).not.toContain('Настоящая тема');
    }
    expect(toHostView(s, 2).phase).toMatchObject({ controls: { kind: 'giveSecret', targets: ['p2', 'p3'] }, questionType: type });
    // до передачи «без вопроса» выглядит обычным котом
    const masked = type === 'secretNoQuestion' ? 'secret' : type;
    expect(pub).toMatchObject({ questionType: masked });
    expect(toPlayerView(s, 'p1', 2)?.phase).toMatchObject({ questionType: masked });
    reject(s, { type: 'giveSecret', by: 'p2', targetId: 'p3', at: 3 }, 'not_your_turn');
    reject(s, { type: 'giveSecret', targetId: 'p1', at: 3 }, 'invalid_target');
    s = run(s, { type: 'giveSecret', by: 'p1', targetId: 'p2', at: 3 });
    reject(s, { type: 'choosePrice', by: 'p1', price: 40, at: 4 }, 'not_your_turn');
    reject(s, { type: 'choosePrice', by: 'p2', price: 75, at: 4 }, 'invalid_price');
    expect(toPlayerView(s, 'p2', 4)?.phase).toMatchObject({ controls: { kind: 'choosePrice' }, texts: [] });
    s = run(s, { type: 'choosePrice', by: 'p2', price: 95, at: 4 });
    if (type === 'secretNoQuestion') {
      expect(points(s)).toEqual([100, 495, 800]);
      expect(s.game?.chooserId).toBe('p2');
      expect(s.game?.stats).toEqual(playing({}).game?.stats);
      // вопроса не задавали: экрану и игроку ни контента, ни ответа
      for (const v of [toScreenView(s, 4), toPlayerView(s, 'p1', 4)]) {
        expect(JSON.stringify(v)).not.toContain('Скрытый текст');
        expect(v?.phase).toMatchObject({ answers: null });
      }
      expect(toScreenView(s, 4).phase).toMatchObject({ content: [], answerContent: null, questionType: type });
    } else {
      expect(s.phase).toMatchObject({ solo: { playerId: 'p2', win: 95, lose: 95 } });
      s = run(s, { type: 'judge', at: 5, correct: false });
      expect(points(s)).toEqual([100, 305, 800]);
      expect(s.phase).toMatchObject({ results: [{ playerId: 'p2', correct: false, delta: -95 }] });
    }
    if (type === 'secretNoQuestion') expect(s.phase).toMatchObject({ results: [{ playerId: 'p2', correct: true, delta: 95 }] });
    expect(s.phase).toMatchObject({ step: type === 'secretNoQuestion' ? { kind: 'reveal' } : { kind: 'awaitReveal', reason: 'wrong' } });
    expect(points(run(s, { type: 'undo', at: 9 }))).toEqual([100, 400, 800]);
  });
  it.each([['any', 3], ['exceptCurrent', 1]] as const)('передача себе: %s, игроков %d', (selectionMode, n) => {
    const s = playing({ type: 'secret', selectionMode }, Array<number>(n).fill(0));
    expect(run(s, { type: 'giveSecret', at: 3, targetId: 'p1' }).phase).toMatchObject({ step: { kind: 'answering' } });
  });
});

describe('аукцион', () => {
  const stake = (by: string, bid: Extract<Action, { type: 'stake' }>['bid'], at = 5): Action => ({ type: 'stake', at, by, bid });
  it('повышение, пас, ва-банк, очерёдность и переход хода победителю', () => {
    let s = playing({ type: 'stake' }, [250, 400, 800]);
    reject(s, stake('p2', { kind: 'allIn' }), 'not_your_turn');
    reject(s, stake('p1', { kind: 'pass' }), 'invalid_bid');
    reject(s, stake('p1', { kind: 'raise', amount: 99 }), 'invalid_bid');
    s = run(s, stake('p1', { kind: 'raise', amount: 125 }), stake('p2', { kind: 'allIn' }));
    expect(toPlayerView(s, 'p3', 5)?.phase).toMatchObject({ controls: { kind: 'stake', canAllIn: true, canPass: true }, texts: [] });
    reject(s, stake('p3', { kind: 'raise', amount: 700 }), 'invalid_bid');
    expect(run(s, stake('p3', { kind: 'pass' })).phase).toMatchObject({ solo: { playerId: 'p2', win: 400 } });
    s = run(s, stake('p3', { kind: 'allIn' }), { type: 'judge', correct: true, at: 6 });
    expect(points(s)).toEqual([250, 400, 1600]);
    expect(s.phase).toMatchObject({ results: [{ playerId: 'p3', correct: true, delta: 800 }] });
    expect(s.game?.chooserId).toBe('p3');
  });
  it('выбирающего удалили: торги начинает первый по очереди', () => {
    let s = run(playing({ type: 'stake' }, [250, 400, 800]), { type: 'undo', at: 3 });
    s = run(s, { type: 'setConnected', at: 3, id: 'p1', connected: false }, { type: 'removePlayer', at: 3, playerId: 'p1' },
      { type: 'pick', at: 4, themeIndex: 0, questionIndex: 0 });
    expect(s.phase).toMatchObject({ step: { kind: 'stake', order: ['p2', 'p3'], turnId: 'p2' } });
    expect(run(s, stake('p2', { kind: 'raise', amount: 100 }), stake('p3', { kind: 'pass' })).phase).toMatchObject({ solo: { playerId: 'p2', win: 100 } });
  });
  it('таймер, номинал при отрицательном счёте, автоматический пас, undo', () => {
    let s = playing({ type: 'stake' }, [-100, 0, 400]);
    const at = 2 + STAKE_TURN_MS;
    expect(run(s, clock(at - 1))).toBe(s);
    reject(s, stake('p1', { kind: 'raise', amount: 100 }, at), 'wrong_phase');
    s = run(s, clock(at));
    expect(s.phase).toMatchObject({ step: { turnId: 'p3', passed: ['p2'] } });
    const answered = run(s, stake('p3', { kind: 'pass' }, at + 1));
    expect(nextDeadline(run(answered, { type: 'undo', at: 90000 }))).toEqual({ at: 90000 + STAKE_TURN_MS });
    expect(run(s, clock(at + STAKE_TURN_MS)).phase).toMatchObject({ solo: { playerId: 'p1', win: 100 } });
  });
});

describe('финал', () => {
  const start = () => run(playing({}, [0, 300, 500]), { type: 'skipRound', at: 10 });
  const stake = () => run(start(), { type: 'removeTheme', by: 'p2', themeIndex: 2, at: 11 },
    { type: 'removeTheme', by: 'p3', themeIndex: 0, at: 12 });
  it('ходы, таймауты по серверным часам и значения по умолчанию', () => {
    const s = start();
    expect(s.phase).toMatchObject({ participants: ['p2', 'p3'], step: { kind: 'remove', turnId: 'p2' } });
    expect(run(s, clock(11))).toBe(s);
    reject(s, { type: 'removeTheme', by: 'p3', themeIndex: 1, at: 11 }, 'not_your_turn');
    const due = 10 + FINAL_REMOVE_MS;
    const second = run(s, clock(due));
    expect(second.phase).toMatchObject({ removed: [2], step: { turnId: 'p3' } });
    reject(second, { type: 'removeTheme', themeIndex: 2, at: due }, 'wrong_phase');
    const bidding = run(second, clock(due + FINAL_REMOVE_MS));
    const deadline = nextDeadline(bidding)?.at ?? 0;
    expect(deadline).toBe(due + FINAL_REMOVE_MS + FINAL_STAKE_MS);
    reject(bidding, { type: 'groupStake', at: deadline, playerId: 'p2', amount: 50 }, 'wrong_phase');
    // секунда на чтение вопроса
    const judging = run(bidding, clock(deadline), clock(deadline + 1000 + FINAL_ANSWER_MS));
    expect(judging.phase).toMatchObject({ stakes: { p2: 1, p3: 1 }, answers: { p2: '', p3: '' }, step: { kind: 'judge' } });
    expect(nextDeadline(judging)).toBeNull();
    reject(judging, { type: 'next', at: deadline + FINAL_ANSWER_MS }, 'wrong_phase');
  });
  it('правка счёта в финале сохраняет исходный предел ставки и состав участников', () => {
    const s = run(stake(), { type: 'adjustScore', playerId: 'p2', score: -100, at: 13 });
    expect(toPlayerView(s, 'p2', 13)?.phase).toMatchObject({ me: { maxStake: 300, participant: true } });
    expect(run(s, { type: 'groupStake', at: 14, playerId: 'p2', amount: 300 }).phase).toMatchObject({ stakes: { p2: 300 } });
  });
  it('тайна ставок и ответов, повторная отправка, вердикты, поочерёдное раскрытие, undo и итоги', () => {
    let s = stake();
    expect(toScreenView(s, 12).phase).toMatchObject({ themeName: 'Б', content: [], answers: null });
    reject(s, { type: 'groupStake', at: 13, playerId: 'p1', amount: 1 }, 'not_participant');
    reject(s, { type: 'groupStake', at: 13, playerId: 'p2', amount: 301 }, 'invalid_stake');
    s = run(s, { type: 'groupStake', at: 13, playerId: 'p2', amount: 1 },
      { type: 'groupStake', at: 14, playerId: 'p2', amount: 227 }, { type: 'groupStake', at: 15, playerId: 'p3', amount: 412 });
    expect(toScreenView(s, 15).phase).toMatchObject({ step: { kind: 'answer' }, content: [{ kind: 'image' }, { kind: 'text' }] });
    s = run(s, { type: 'groupAnswer', at: 16, playerId: 'p3', text: 'Тайна третьего' },
      { type: 'groupAnswer', at: 17, playerId: 'p2', text: 'Ответ второго' });
    expect(HostView.parse(toHostView(s, 17)).phase).toMatchObject({ entries: [{ stake: 227 }, { answer: 'Тайна третьего', stake: 412 }] });
    const phone = PlayerView.parse(toPlayerView(s, 'p2', 17));
    expect(phone.phase).toMatchObject({ me: { stake: 227, answer: 'Ответ второго' } });
    for (const v of [phone, ScreenView.parse(toScreenView(s, 17))]) {
      expect(JSON.stringify(v)).not.toMatch(/Тайна третьего|412|Эталон/);
    }
    expect(JSON.stringify(phone)).not.toContain('Images/');
    s = run(s, { type: 'groupJudge', at: 18, playerId: 'p2', correct: false },
      { type: 'groupJudge', at: 19, playerId: 'p3', correct: true }, { type: 'next', at: 20 });
    expect(points(s)).toEqual([0, 73, 500]);
    // правильный ответ — только после последнего участника (У6)
    expect(toScreenView(s, 20).phase).toMatchObject({ answers: null, answerContent: null, revealed: [{ playerId: 'p2', correct: false }] });
    expect(toPlayerView(s, 'p1', 20)?.phase).toMatchObject({ answers: null });
    expect(JSON.stringify(toScreenView(s, 20))).not.toMatch(/Тайна третьего|Эталон/);
    const undone = run(s, { type: 'undo', at: 21 });
    expect(points(undone)).toEqual([0, 300, 500]);
    expect(toScreenView(undone, 21).phase).toMatchObject({ revealed: [], answers: null });
    s = run(s, { type: 'next', at: 22 });
    expect(toScreenView(s, 22).phase).toMatchObject({ answers: ['Эталон'], revealed: [{ playerId: 'p2' }, { playerId: 'p3' }] });
    expect(toPlayerView(s, 'p1', 22)?.phase).toMatchObject({ answers: ['Эталон'] });
    s = run(s, { type: 'next', at: 23 });
    expect(s.phase.kind).toBe('finished');
    expect(points(s)).toEqual([0, 73, 912]);
    expect(s.game?.stats.p3).toEqual({ correct: 1, wrong: 0 });
  });
});
