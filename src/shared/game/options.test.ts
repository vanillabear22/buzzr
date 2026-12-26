import { describe, expect, it } from 'vitest';
import type { Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { reduce } from './reduce.ts';
import { DEFAULT_SETTINGS, type GameSettings, type State } from './state.ts';
import { introOver, lobbyWith, question, run, samplePack } from './testing.ts';
import { HostView, PlayerView, ScreenView, toHostView, toPlayerView, toScreenView } from './views.ts';

const text = (label: string, value: string) => ({ label, item: { kind: 'text' as const, text: value, placement: 'screen' as const } });
const image = { label: 'C', item: { kind: 'image' as const, src: 'Images/c.png', placement: 'screen' as const, waitForFinish: true } };
const choice = { answers: ['B'], options: [text('A', 'Фейк'), text('B', 'Правда'), image] };

/** Раунд из одного вопроса с вариантами и финал с ними же; вопрос выбран игроком p1 в момент 2. */
function picked(extra: Partial<Question> = {}, settings: Partial<GameSettings> = {}, players = 3): State {
  const pack = { ...samplePack(), rounds: [
    { name: 'Р', kind: 'standard' as const, themes: [{ name: 'Т', questions: [question(100, 'Q', { ...choice, ...extra })] }] },
    { name: 'Ф', kind: 'final' as const, themes: [{ name: 'Финальная', questions: [question(0, 'F', choice)] }] },
  ] };
  return run(lobbyWith(players), { type: 'updateSettings', at: 0, settings: { ...DEFAULT_SETTINGS, ...settings } },
    { type: 'startGame', at: 0, pack, random: 0 }, { type: 'next', at: 1 }, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 });
}
const buzz = (playerId: string, at: number): Action => ({ type: 'buzz', at, playerId });
const choose = (by: string, label: string, at = 3000): Action => ({ type: 'chooseOption', at, by, label });
const windowOver = (at: number): Action => ({ type: 'timeout', at, random: 0 });
/** p1 нажал первым и отвечает. */
function answering(extra: Partial<Question> = {}, settings: Partial<GameSettings> = {}, players = 3): State {
  return run(picked(extra, settings, players), introOver, { type: 'openButtons', at: 2000 }, buzz('p1', 2100), windowOver(2500));
}
const reject = (state: State, action: Action, code: string) =>
  expect(reduce(state, action)).toMatchObject({ ok: false, error: { code } });
const score = (state: State, id = 'p1') => state.players.find((player) => player.id === id)?.score;

describe('ответ вариантом с телефона', () => {
  it('верный: цена, ход, статистика и текст варианта в истории', () => {
    const state = run(answering(), choose('p1', 'B'));
    expect(score(state)).toBe(100);
    expect(state.phase).toMatchObject({ step: { kind: 'awaitReveal', reason: 'correct' }, results: [{ playerId: 'p1', correct: true, answer: 'B' }] });
    expect(state.game).toMatchObject({ chooserId: 'p1', stats: { p1: { correct: 1, wrong: 0 } }, answers: [{ text: 'B. Правда' }] });
  });

  it('неверный: кнопки открываются снова, выбранная метка больше не принимается', () => {
    let state = run(answering(), choose('p1', 'A'));
    expect(score(state)).toBe(-100);
    expect(state.phase).toMatchObject({ step: { kind: 'open' }, excluded: ['p1'] });
    state = run(state, buzz('p2', 4000), windowOver(4500));
    reject(state, choose('p2', 'A'), 'wrong_phase');
    expect(run(state, choose('p2', 'B')).phase).toMatchObject({ step: { reason: 'correct' } });
  });

  it('неверный в режиме очереди: отвечает следующий из нажавших', () => {
    const state = run(answering({}, { answerOrder: 'queue' }), buzz('p2', 2600), choose('p1', 'A'));
    expect(state.phase).toMatchObject({ step: { kind: 'answering', playerId: 'p2' } });
  });

  it('остался один вариант: вопрос заканчивается, и в режиме очереди тоже', () => {
    const options = choice.options.slice(0, 2);
    for (const answerOrder of ['rebuzz', 'queue'] as const) {
      const state = run(answering({ options }, { answerOrder }), buzz('p2', 2600), choose('p1', 'A'));
      expect(state.phase).toMatchObject({ step: { kind: 'awaitReveal', reason: 'wrong' } });
    }
    // устный неверный ответ варианта не называет: правильный остаётся неизвестен
    expect(run(answering({ options }), { type: 'judge', at: 3000, correct: false }).phase).toMatchObject({ step: { kind: 'open' } });
  });

  it('выбыли все — «все ошиблись»', () => {
    expect(run(answering({}, {}, 1), choose('p1', 'A')).phase).toMatchObject({ step: { kind: 'awaitReveal', reason: 'allWrong' } });
  });

  it('отказы: не отвечающий, чужая метка, не время, вопрос без вариантов, ведущий отключился', () => {
    const state = answering();
    reject(state, choose('p2', 'B'), 'not_your_turn');
    reject(state, choose('p1', 'Z'), 'wrong_phase');
    reject(state, choose('p1', ''), 'wrong_phase');
    reject(picked(), choose('p1', 'B'), 'wrong_phase');
    reject(answering({ options: undefined }), choose('p1', 'B'), 'wrong_phase');
    reject(run(state, { type: 'setHostConnected', at: 2600, connected: false }), choose('p1', 'B'), 'host_disconnected');
  });

  it('ведущий отменяет вердикт системы и может вынести свой', () => {
    const undone = run(answering(), choose('p1', 'A'), { type: 'undo', at: 3100 });
    expect(score(undone)).toBe(0);
    expect(undone.phase).toMatchObject({ step: { kind: 'answering', playerId: 'p1' }, results: [] });
    expect(undone.game?.answers).toEqual([]);
    const judged = run(undone, { type: 'judge', at: 3200, correct: true });
    expect(judged.phase).toMatchObject({ results: [{ playerId: 'p1', correct: true, delta: 100 }] });
    expect(judged.game?.answers[0]).not.toHaveProperty('text');
  });

  it('вопросы одного игрока: выигрыш и проигрыш по их правилам', () => {
    const noRisk = picked({ type: 'noRisk' });
    expect(score(run(noRisk, choose('p1', 'B')))).toBe(200);
    const lost = run(noRisk, choose('p1', 'A'));
    expect(score(lost)).toBe(0);
    expect(lost.phase).toMatchObject({ step: { kind: 'awaitReveal', reason: 'wrong' } });
    const cat = run(picked({ type: 'secret' }), { type: 'giveSecret', at: 3, by: 'p1', targetId: 'p2' });
    reject(cat, choose('p1', 'B'), 'not_your_turn');
    expect(score(run(cat, choose('p2', 'A')), 'p2')).toBe(-100);
  });
});

/** Представления всех ролей, проверенные своими схемами. */
function views(state: State) {
  const host = toHostView(state, 0);
  const screen = toScreenView(state, 0);
  const players = ['p1', 'p2'].map((id) => toPlayerView(state, id, 0));
  expect(HostView.parse(host)).toEqual(host);
  expect(ScreenView.parse(screen)).toEqual(screen);
  for (const player of players) expect(PlayerView.parse(player)).toEqual(player);
  return { host: host.phase, screen: screen.phase, p1: players[0]?.phase, p2: players[1]?.phase };
}

describe('кто видит варианты', () => {
  const phone = [{ label: 'A', text: 'Фейк' }, { label: 'B', text: 'Правда' }, { label: 'C', text: null }];

  it.each([
    ['тема и цена', picked()],
    ['передача кота', picked({ type: 'secret' })],
    ['цена кота', run(picked({ type: 'secret', priceRange: { min: 1, max: 5, step: 1 } }), { type: 'giveSecret', at: 3, by: 'p1', targetId: 'p2' })],
    ['торг', picked({ type: 'stake' })],
  ])('%s: только ведущий', (_, state) => {
    const { host, screen, p1, p2 } = views(state);
    expect(host).toMatchObject({ options: [{ label: 'A' }, { label: 'B', correct: true }, { label: 'C' }], answers: ['B. Правда'] });
    expect(screen).toMatchObject({ options: [] });
    for (const view of [screen, p1, p2]) expect(JSON.stringify(view)).not.toContain('Правда');
  });

  it('во время вопроса: экран — без правильной метки, телефон — только у отвечающего', () => {
    const { screen, p1, p2 } = views(answering());
    expect(screen).toMatchObject({ answers: null, options: [{ label: 'A' }, { label: 'B' }, { label: 'C', item: { kind: 'image' } }] });
    expect(JSON.stringify(screen)).not.toContain('"correct"');
    expect(p1).toMatchObject({ controls: { kind: 'chooseOption', options: phone }, answers: null });
    expect(p2).toMatchObject({ controls: { kind: 'none' } });
    expect(JSON.stringify(p2)).not.toContain('Правда');
  });

  it('показ ответа: экран выделяет правильный, игрок видит метку с текстом', () => {
    const { screen, p2 } = views(run(answering(), choose('p1', 'A'), { type: 'reveal', at: 4000 }));
    expect(screen).toMatchObject({ options: [{ label: 'A' }, { label: 'B', correct: true }, { label: 'C' }], results: [{ answer: 'A' }] });
    expect(p2).toMatchObject({ answers: ['B. Правда'] });
  });

  it('у изображения строка ответа — метка', () => {
    expect(views(run(answering({ answers: ['C'] }), { type: 'reveal', at: 4000 })).p1).toMatchObject({ answers: ['C'] });
  });
});

describe('финал с вариантами', () => {
  const answer = (playerId: string, value: string): Action => ({ type: 'finalAnswer', at: 6000, playerId, text: value });
  /** Шаг ответов: участники p1 и p2 со ставками. */
  function final(): State {
    return run(picked({}, {}, 2),
      ...['p1', 'p2'].map((playerId): Action => ({ type: 'adjustScore', at: 3, playerId, score: 500 })),
      { type: 'skipRound', at: 5000 },
      ...['p1', 'p2'].map((playerId): Action => ({ type: 'finalStake', at: 5001, playerId, amount: 100 })));
  }

  it('ответ — только метка варианта; когда ответили все, вердикты выставляет система', () => {
    const start = final();
    reject(start, answer('p1', 'Правда'), 'wrong_phase');
    reject(start, answer('p1', ''), 'wrong_phase');
    const first = run(start, answer('p1', 'A'), answer('p1', 'B'));
    expect(first.phase).toMatchObject({ step: { kind: 'answer' }, verdicts: {} });
    expect(run(first, answer('p2', 'A')).phase).toMatchObject({ step: { kind: 'judge' }, verdicts: { p1: true, p2: false } });
  });

  it('по таймеру пустой ответ неверен; ведущий меняет вердикт, в истории — текст варианта', () => {
    const judged = run(final(), answer('p1', 'A'), { type: 'timeout', at: 5001 + DEFAULT_SETTINGS.finalAnswerSec * 1000, random: 0 });
    expect(judged.phase).toMatchObject({ step: { kind: 'judge' }, verdicts: { p1: false, p2: false }, answers: { p2: '' } });
    const at = 60000;
    const done = run(judged, { type: 'finalJudge', at, playerId: 'p1', correct: true }, { type: 'next', at }, { type: 'next', at });
    expect(done.players.map((player) => player.score)).toEqual([600, 400]);
    expect(done.game?.answers).toMatchObject([{ text: 'A. Фейк', correct: true }, { text: '', correct: false }]);
  });

  it('варианты — участнику на шаге ответов; ответы ролям приходят с текстом', () => {
    const start = run(final(), answer('p1', 'A'));
    const { host, screen, p1, p2 } = views(start);
    expect(p1).toMatchObject({ options: [{ label: 'A' }, { label: 'B' }, { label: 'C', text: null }], me: { answer: 'A', answerText: 'A. Фейк' } });
    expect(p2).toMatchObject({ me: { answer: null, answerText: null } });
    expect(screen).toMatchObject({ options: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] });
    expect(JSON.stringify([screen, p1, p2])).not.toContain('"correct"');
    expect(host).toMatchObject({ entries: [{ answer: 'A. Фейк' }, { answer: null }] });
    const at = 6001;
    const revealed = run(start, answer('p2', 'B'), { type: 'next', at });
    expect(views(revealed).p2).toMatchObject({ options: [], answers: null, revealed: [{ answer: 'A. Фейк' }] });
    expect(views(run(revealed, { type: 'next', at })).p2).toMatchObject({ answers: ['B. Правда'] });
  });

  it('пока идут ставки, вариантов у экрана и игроков нет', () => {
    const staking = run(picked({}, {}, 2), { type: 'adjustScore', at: 3, playerId: 'p1', score: 500 }, { type: 'skipRound', at: 5000 });
    const { screen, p1 } = views(staking);
    expect(screen).toMatchObject({ step: { kind: 'stake' }, options: [] });
    expect(p1).toMatchObject({ options: [] });
  });
});
