import { describe, expect, it } from 'vitest';
import type { Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { reduce } from './reduce.ts';
import { DEFAULT_SETTINGS, GameSettings, State } from './state.ts';
import { introOver, lobbyWith, question, run, samplePack, TEST_SETTINGS } from './testing.ts';
import { nextDeadline } from './timers.ts';
import { HostView, PlayerView, ScreenView, toHostView, toPlayerView, toScreenView } from './views.ts';

const text = (label: string, value: string) => ({ label, item: { kind: 'text' as const, text: value, placement: 'screen' as const } });
const choice = { answers: ['B'], options: [text('A', 'Фейк'), text('B', 'Правда')] };
const ANSWER_MS = DEFAULT_SETTINGS.finalAnswerSec * 1000;

/** Табло из двух вопросов; ход у p1. `before` — что случилось до выбора. */
function board(extra: Partial<Question>, settings: Partial<GameSettings> = {}, ...before: Action[]): State {
  const pack = { ...samplePack(), rounds: [
    { name: 'Р', kind: 'standard' as const, themes: [{ name: 'Т', questions: [question(100, 'Q', extra), question(200, 'Q2', extra)] }] },
  ] };
  return run(lobbyWith(3), { type: 'updateSettings', at: 0, settings: { ...TEST_SETTINGS, ...settings } },
    { type: 'startGame', at: 0, pack, random: 0 }, { type: 'next', at: 1 }, ...before);
}
const pick: Action = { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 };
/** Шаг ответов с момента 2000. */
const answering = (extra: Partial<Question> = {}, ...before: Action[]) =>
  run(board({ type: 'forAll', ...extra }, {}, ...before), pick, introOver, { type: 'openButtons', at: 2000 });
const answer = (playerId: string, value: string, at = 3000): Action => ({ type: 'groupAnswer', at, playerId, text: value });
const verdict = (playerId: string, correct: boolean): Action => ({ type: 'groupJudge', at: 5000, playerId, correct });
const next: Action = { type: 'next', at: 6000 };
const reject = (state: State, action: Action, code: string) =>
  expect(reduce(state, action)).toMatchObject({ ok: false, error: { code } });
const scores = (state: State) => state.players.map((player) => player.score);
const gone = (id: string): Action => ({ type: 'setConnected', at: 1, id, connected: false });

describe('участники', () => {
  it('подключённые при выборе; потом состав не меняется', () => {
    const state = run(answering({}, gone('p3')), { type: 'setConnected', at: 2100, id: 'p3', connected: true }, gone('p2'));
    expect(state.phase).toMatchObject({ group: { participants: ['p1', 'p2'] } });
    reject(state, answer('p3', 'x'), 'not_participant');
    reject(state, { type: 'removePlayer', at: 2200, playerId: 'p2' }, 'player_busy');
  });

  it('подключённых нет — участвуют все', () => {
    expect(answering({}, gone('p1'), gone('p2'), gone('p3')).phase).toMatchObject({ group: { participants: ['p1', 'p2', 'p3'] } });
  });

  it('кнопок нет ни на чтении, ни на ответах', () => {
    const reading = run(board({ type: 'forAll' }), pick, introOver);
    for (const state of [reading, answering()]) reject(state, { type: 'buzz', at: 2500, playerId: 'p1' }, 'wrong_phase');
  });
});

describe('ответы', () => {
  it('на чтении не принимаются; автооткрытие начинает их само', () => {
    const reading = run(board({ type: 'forAll' }, { openButtons: 'auto' }), pick, introOver);
    reject(reading, answer('p1', 'x'), 'wrong_phase');
    const at = nextDeadline(reading)!.at;
    expect(run(reading, { type: 'timeout', at, random: 0 }).phase).toMatchObject({ step: { kind: 'groupAnswer', startedAt: at } });
  });

  it('замена обновляет время; когда ответили все — проверка', () => {
    const state = run(answering(), answer('p1', ' раз ', 3000), answer('p2', 'два', 3100), answer('p1', 'три', 3200));
    expect(state.phase).toMatchObject({ step: { kind: 'groupAnswer' }, group: { answers: { p1: 'три' }, answeredAt: { p1: 3200, p2: 3100 } } });
    expect(run(state, answer('p3', '')).phase).toMatchObject({ step: { kind: 'groupJudge' }, group: { verdicts: {} } });
  });

  it('отказы: длинный, не из вариантов, после срока, вне группового вопроса', () => {
    reject(answering(), answer('p1', 'x'.repeat(201)), 'wrong_phase');
    reject(answering(choice), answer('p1', 'Правда'), 'wrong_phase');
    reject(answering(), answer('p1', 'x', 2000 + ANSWER_MS), 'wrong_phase');
    reject(run(board({}), pick, introOver), answer('p1', 'x'), 'wrong_phase');
  });

  it('время вышло: недостающие пустые, с вариантами — неверны', () => {
    const state = run(answering(choice), answer('p1', 'B'));
    expect(nextDeadline(state)).toEqual({ at: 2000 + ANSWER_MS });
    expect(run(state, { type: 'timeout', at: 2000 + ANSWER_MS, random: 0 }).phase).toMatchObject({
      step: { kind: 'groupJudge' }, group: { answers: { p1: 'B', p2: '', p3: '' }, verdicts: { p1: true, p2: false, p3: false } },
    });
  });

  it('без ведущего ответы принимаются, отсчёт стоит', () => {
    const paused = run(answering(), { type: 'setHostConnected', at: 2500, connected: false }, answer('p1', 'x', 900_000));
    const back = run(paused, { type: 'setHostConnected', at: 1_000_000, connected: true });
    expect(back.phase).toMatchObject({ step: { startedAt: 999_500 }, group: { answers: { p1: 'x' } } });
  });
});

describe('проверка и раскрытие', () => {
  const judged = () => run(answering(), answer('p1', 'а', 3000), answer('p2', 'б', 3200), answer('p3', 'в', 3100),
    verdict('p1', false), verdict('p2', true), verdict('p3', true));

  it('без всех вердиктов дальше нельзя; вердикт можно сменить', () => {
    const state = run(answering(), answer('p1', 'а'), answer('p2', 'б'), answer('p3', 'в'), verdict('p1', true), verdict('p2', true));
    reject(state, next, 'wrong_phase');
    const done = run(state, verdict('p3', true), verdict('p1', false), next);
    expect(scores(done)).toEqual([-100, 100, 100]);
  });

  it('±цена всем сразу, статистика, история; ход — у самого раннего верного', () => {
    const state = run(judged(), next);
    expect(scores(state)).toEqual([-100, 100, 100]);
    expect(state.phase).toMatchObject({ step: { kind: 'reveal' }, results: [
      { playerId: 'p1', correct: false, delta: -100, answer: 'а' }, { playerId: 'p2', delta: 100 }, { playerId: 'p3', delta: 100 }] });
    expect(state.game).toMatchObject({ chooserId: 'p3', stats: { p1: { correct: 0, wrong: 1 }, p3: { correct: 1, wrong: 0 } } });
    expect(state.game?.answers).toMatchObject([{ playerId: 'p1', price: 100, text: 'а' }, { playerId: 'p2' }, { playerId: 'p3' }]);
    expect(run(state, next).phase).toMatchObject({ kind: 'board' });
  });

  it('верных нет — выбирает тот же', () => {
    expect(run(judged(), verdict('p2', false), verdict('p3', false), next).game).toMatchObject({ chooserId: 'p1' });
  });

  it('отмена раскрытия возвращает проверку, пропуск раунда ответы не засчитывает', () => {
    const undone = run(judged(), next, { type: 'undo', at: 7000 });
    expect(scores(undone)).toEqual([0, 0, 0]);
    expect(undone.phase).toMatchObject({ step: { kind: 'groupJudge' }, results: [], group: { verdicts: { p2: true } } });
    expect(undone.game).toMatchObject({ chooserId: 'p1', answers: [] });
    expect(scores(run(judged(), { type: 'skipRound', at: 7000 }))).toEqual([0, 0, 0]);
  });
});

describe('ставка всех', () => {
  const STAKE_MS = DEFAULT_SETTINGS.finalStakeSec * 1000;
  const score = (playerId: string, value: number): Action => ({ type: 'adjustScore', at: 1, playerId, score: value });
  const stake = (playerId: string, amount: number, at = 100): Action => ({ type: 'groupStake', at, playerId, amount });
  /** Шаг ставок с момента 2, цена 100. Счёт p1, p2, p3 — 500, 300, 99: p3 не играет. */
  const staking = (extra: Partial<Question> = {}, ...before: Action[]) =>
    run(board({ type: 'stakeAll', ...extra }, {}, score('p1', 500), score('p2', 300), score('p3', 99), ...before), pick);
  const judged = () => run(staking(), stake('p1', 500), stake('p2', 150), { type: 'openButtons', at: 2000 },
    answer('p1', 'а', 3000), answer('p2', 'б', 2900), verdict('p1', true), verdict('p2', false));

  it('играют те, у кого счёт не меньше цены; остальным — not_participant', () => {
    const state = staking({}, score('p3', 100), gone('p1'));
    expect(state.phase).toMatchObject({ step: { kind: 'groupStake', startedAt: 2 }, group: { participants: ['p3', 'p2'], stakes: {} } });
    reject(staking(), stake('p3', 99), 'not_participant');
    reject(staking(), { type: 'buzz', at: 100, playerId: 'p1' }, 'wrong_phase');
  });

  it('поставить не может никто — играется как forAll', () => {
    const before = ['p1', 'p2', 'p3'].map((id) => score(id, 99));
    const reading = run(staking({}, ...before), introOver);
    expect(reading.phase).toMatchObject({ step: { kind: 'reading' }, group: { participants: ['p1', 'p2', 'p3'], stakes: null } });
    reject(reading, stake('p1', 99, 2000), 'wrong_phase');
    const done = run(reading, { type: 'openButtons', at: 2000 }, answer('p1', 'а'), answer('p2', 'б'), answer('p3', 'в'),
      verdict('p1', true), verdict('p2', false), verdict('p3', false), next);
    expect(done.phase).toMatchObject({ step: { kind: 'reveal' } });
    expect(scores(done)).toEqual([199, -1, -1]);
  });

  it('от цены до счёта при выборе; ставку можно менять, пока не поставили все', () => {
    for (const amount of [99, 501, 150.5]) reject(staking(), stake('p1', amount), 'invalid_stake');
    // правка счёта во время ставок предел не меняет
    const state = run(staking(), score('p1', 50), stake('p1', 100), stake('p1', 500));
    expect(state.phase).toMatchObject({ step: { kind: 'groupStake' }, group: { stakes: { p1: 500 } } });
    reject(state, answer('p1', 'x', 100), 'wrong_phase');
    const reading = run(state, stake('p2', 100, 200));
    expect(reading.phase).toMatchObject({ step: { kind: 'reading', startedAt: 200 }, group: { stakes: { p1: 500, p2: 100 } } });
    expect(reading.phase).not.toHaveProperty('step.intro');
    reject(reading, stake('p2', 200, 300), 'wrong_phase');
  });

  it('время вышло: недостающие ставки — цена; поздняя ставка не принимается', () => {
    const state = run(staking(), stake('p1', 400));
    const at = 2 + STAKE_MS;
    expect(nextDeadline(state)).toEqual({ at });
    reject(state, stake('p2', 200, at), 'wrong_phase');
    expect(run(state, { type: 'timeout', at: at - 1, random: 0 })).toBe(state);
    expect(run(state, { type: 'timeout', at, random: 0 }).phase).toMatchObject({ step: { kind: 'reading' }, group: { stakes: { p1: 400, p2: 100 } } });
  });

  it('кадры вопроса во время ставок не сменяются', () => {
    const image = (src: string) => ({ kind: 'image' as const, src, placement: 'screen' as const, waitForFinish: true });
    expect(nextDeadline(staking({ content: [image('Images/1.png'), image('Images/2.png')] }))).toEqual({ at: 2 + STAKE_MS });
  });

  it('без ведущего ставки принимаются, отсчёт стоит; отмена начинает его заново', () => {
    const paused = run(staking(), { type: 'setHostConnected', at: 1002, connected: false }, stake('p1', 200, 900_000));
    const back = run(paused, { type: 'setHostConnected', at: 1_000_000, connected: true });
    expect(back.phase).toMatchObject({ step: { kind: 'groupStake', startedAt: 999_000 }, group: { stakes: { p1: 200 } } });
    expect(run(staking(), score('p3', 0), { type: 'undo', at: 5000 }).phase).toMatchObject({ step: { kind: 'groupStake', startedAt: 5000 } });
    expect(run(staking(), { type: 'undo', at: 5000 }).phase).toMatchObject({ kind: 'board' });
  });

  it('раскрытие по одному по возрастанию счёта: ±ставка; ответ и ход — после последнего', () => {
    const first = run(judged(), next);
    expect(scores(first)).toEqual([500, 150, 99]);
    expect(first.phase).toMatchObject({ step: { kind: 'groupReveal' }, results: [{ playerId: 'p2', correct: false, delta: -150, answer: 'б' }] });
    reject(first, verdict('p1', false), 'wrong_phase');
    const last = run(first, next);
    expect(scores(last)).toEqual([1000, 150, 99]);
    expect(last.phase).toMatchObject({ step: { kind: 'reveal' }, results: [{ playerId: 'p2' }, { playerId: 'p1', delta: 500 }] });
    expect(last.game).toMatchObject({ chooserId: 'p1', stats: { p1: { correct: 1 }, p2: { wrong: 1 }, p3: { correct: 0, wrong: 0 } },
      answers: [{ playerId: 'p2', delta: -150, price: 100 }, { playerId: 'p1', delta: 500 }] });
    expect(run(last, next).phase).toMatchObject({ kind: 'board' });
  });

  it('ход — у самого раннего верного, а не у раскрытого последним', () => {
    expect(run(judged(), verdict('p2', true), next, next).game).toMatchObject({ chooserId: 'p2' });
  });

  it('отмена возвращает раскрытие на шаг, пропуск раунда нераскрытых не считает', () => {
    const undone = run(judged(), next, next, { type: 'undo', at: 7000 });
    expect(scores(undone)).toEqual([500, 150, 99]);
    expect(undone.phase).toMatchObject({ step: { kind: 'groupReveal' }, results: [{ playerId: 'p2' }] });
    expect(undone.game?.answers).toHaveLength(1);
    expect(scores(run(judged(), next, { type: 'skipRound', at: 7000 }))).toEqual([500, 150, 99]);
  });

  it('до конца ставок вопроса нет ни у кого, кроме ведущего; нераскрытых ответов — тоже', () => {
    const state = run(staking(), stake('p1', 444));
    expect(toPlayerView(state, 'p1', 0)?.phase).toMatchObject({ me: { stake: 444 }, controls: { kind: 'groupStake', min: 100, max: 500 } });
    expect(toPlayerView(state, 'p2', 0)?.phase).toMatchObject({ me: { stake: null }, controls: { kind: 'groupStake', min: 100, max: 300 } });
    expect(toPlayerView(state, 'p3', 0)?.phase).toMatchObject({ me: null, controls: { kind: 'none' } });
    const mine = toPlayerView(state, 'p1', 0);
    expect(PlayerView.parse(mine)).toEqual(mine);
    for (const view of [toScreenView(state, 0), mine, toPlayerView(state, 'p2', 0), toPlayerView(state, 'p3', 0)]) {
      expect(view?.phase).toMatchObject({ themeName: 'Т', price: 100, timer: { startedAt: 2, durationMs: STAKE_MS } });
      expect(JSON.stringify(view)).not.toMatch(/"Q"|ответ Q/);
      expect(view?.phase).toMatchObject({ group: { staked: ['p1'], submitted: [] } });
      if (view !== mine) expect(JSON.stringify(view)).not.toContain('444');
    }
    const host = toHostView(state, 0);
    expect(HostView.parse(host)).toEqual(host);
    expect(host.phase).toMatchObject({ content: [{ text: 'Q' }], entries: [{ playerId: 'p2', stake: null }, { playerId: 'p1', stake: 444, limit: 500 }] });
    // правка счёта предел не меняет, ведущий видит прежний
    expect(toHostView(run(state, { type: 'adjustScore', at: 3, playerId: 'p1', score: 50 }), 0).phase).toMatchObject({ entries: [{ limit: 300 }, { limit: 500 }] });
    // ставки не видны и после них: ни на чтении, ни на ответах, ни на проверке
    const reading = run(state, stake('p2', 233));
    const answers = run(reading, { type: 'openButtons', at: 2000 });
    const judging = run(answers, answer('p1', 'а'), answer('p2', 'б'));
    for (const later of [reading, answers, judging]) {
      for (const view of [toScreenView(later, 0), toPlayerView(later, 'p3', 0)]) expect(JSON.stringify(view)).not.toMatch(/444|233/);
      expect(JSON.stringify(toPlayerView(later, 'p1', 0))).not.toContain('233');
    }
    const first = run(judged(), next);
    for (const view of [toScreenView(first, 0), toPlayerView(first, 'p2', 0)]) {
      expect(view?.phase).toMatchObject({ step: { kind: 'groupReveal' }, results: [{ playerId: 'p2' }], answers: null });
      expect(JSON.stringify(view)).not.toContain('"а"');
    }
  });

  it('сохранение читается; группа прежней версии — без ставок', () => {
    const state = run(staking(), stake('p1', 200));
    expect(State.parse(JSON.parse(JSON.stringify(state)))).toEqual(state);
    const saved = JSON.parse(JSON.stringify(answering()), (key, value: unknown) => (key.startsWith('stakes') || key === 'stakeLimits' ? undefined : value)) as unknown;
    expect(State.parse(saved).phase).toMatchObject({ group: { stakes: null, stakeLimits: {} } });
  });
});

describe('optionsForAll', () => {
  const group = (extra: Partial<Question>, optionsForAll: boolean) => {
    const { phase } = run(board(extra, { optionsForAll }), pick);
    return phase.kind === 'question' && phase.group !== null;
  };

  it('действует только на обычный вопрос с вариантами', () => {
    expect(group(choice, true)).toBe(true);
    expect(group(choice, false)).toBe(false);
    expect(group({}, true)).toBe(false);
    for (const type of ['secret', 'stake', 'noRisk'] as const) expect(group({ ...choice, type }, true)).toBe(false);
  });

  it('смена во время вопроса его не меняет', () => {
    const state = run(board(choice, { optionsForAll: true }), pick, introOver,
      { type: 'updateSettings', at: 1800, settings: DEFAULT_SETTINGS }, { type: 'openButtons', at: 2000 });
    expect(state.phase).toMatchObject({ step: { kind: 'groupAnswer' } });
  });

  it('старые настройки и сохранение без новых полей читаются', () => {
    const legacy: Partial<GameSettings> = { ...DEFAULT_SETTINGS };
    delete legacy.optionsForAll;
    expect(GameSettings.parse(legacy).optionsForAll).toBe(false);
    const saved = JSON.parse(JSON.stringify(run(board({}), pick)), (key, value: unknown) => (key === 'group' ? undefined : value)) as unknown;
    expect(State.parse(saved).phase).toMatchObject({ group: null });
  });
});

describe('кто что видит', () => {
  function views(state: State) {
    const host = toHostView(state, 0);
    const screen = toScreenView(state, 0);
    const [p1, p2, p3] = ['p1', 'p2', 'p3'].map((id) => toPlayerView(state, id, 0));
    expect(HostView.parse(host)).toEqual(host);
    expect(ScreenView.parse(screen)).toEqual(screen);
    for (const player of [p1, p2, p3]) expect(PlayerView.parse(player)).toEqual(player);
    return { host: host.phase, screen: screen.phase, p1: p1?.phase, p2: p2?.phase, p3: p3?.phase };
  }

  it('ответы: чужих нет ни у кого, кроме ведущего; не участник отвечать не может', () => {
    const { host, screen, p1, p2, p3 } = views(run(answering({}, gone('p3')), answer('p1', 'секрет')));
    expect(host).toMatchObject({ entries: [{ playerId: 'p1', answer: 'секрет', verdict: null }, { playerId: 'p2', answer: null }] });
    for (const view of [screen, p1, p2, p3]) {
      expect(view).toMatchObject({ group: { participants: ['p1', 'p2'], submitted: ['p1'] }, timer: { startedAt: 2000, durationMs: ANSWER_MS }, answers: null });
      expect(JSON.stringify(view)).not.toContain('ответ Q');
    }
    for (const view of [screen, p2, p3]) expect(JSON.stringify(view)).not.toContain('секрет');
    expect(p1).toMatchObject({ me: { answer: 'секрет' }, controls: { kind: 'groupAnswer', options: [] } });
    expect(p2).toMatchObject({ me: { answer: null }, controls: { kind: 'groupAnswer' } });
    expect(p3).toMatchObject({ me: null, controls: { kind: 'none' } });
  });

  it('варианты — участнику на ответах; проверка вердиктов не выдаёт; раскрытие видят все', () => {
    const start = answering(choice);
    expect(views(run(board({ ...choice, type: 'forAll' }), pick, introOver)).p1).toMatchObject({ controls: { kind: 'none' } });
    expect(views(start).p1).toMatchObject({ controls: { options: [{ label: 'A', text: 'Фейк' }, { label: 'B', text: 'Правда' }] } });
    const judge = run(start, answer('p1', 'A'), answer('p2', 'B'), answer('p3', 'B'));
    const { host, screen, p1, p2 } = views(judge);
    expect(host).toMatchObject({ entries: [{ answer: 'A. Фейк', verdict: false }, { verdict: true }, { verdict: true }] });
    expect(p1).toMatchObject({ me: { answer: 'A', answerText: 'A. Фейк' } });
    for (const view of [screen, p1, p2]) {
      expect(view).toMatchObject({ results: [], answers: null });
      expect(JSON.stringify(view)).not.toContain('"correct"');
    }
    const shown = views(run(judge, next));
    for (const view of [shown.screen, shown.p1, shown.p2]) {
      expect(view).toMatchObject({ answers: ['B. Правда'], results: [{ playerId: 'p1', answer: 'A', correct: false }, { answer: 'B' }, { answer: 'B' }] });
    }
  });
});
