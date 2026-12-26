import { describe, expect, it } from 'vitest';
import type { Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { reduce } from './reduce.ts';
import { DEFAULT_SETTINGS, GameSettings, State } from './state.ts';
import { introOver, lobbyWith, question, run, samplePack } from './testing.ts';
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
  return run(lobbyWith(3), { type: 'updateSettings', at: 0, settings: { ...DEFAULT_SETTINGS, ...settings } },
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
