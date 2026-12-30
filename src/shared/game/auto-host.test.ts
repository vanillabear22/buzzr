import { describe, expect, it } from 'vitest';
import type { ContentItem, Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { autoHostMove, pendingAnswers } from './auto-host.ts';
import { MAX_SHOW_MS } from './config.ts';
import { reduce } from './reduce.ts';
import { checkAnswer } from './rules.ts';
import { AUTO_SETTINGS, DEFAULT_SETTINGS, State } from './state.ts';
import { inQuestion, lobbyWith, must, question, run, started, TEST_SETTINGS } from './testing.ts';
import { nextDeadline } from './timers.ts';
import { toHostView, toPlayerView, toScreenView } from './views.ts';

const auto = (at = 0): Action => ({ type: 'setHostMode', at, mode: 'auto' });
const human = (at = 0): Action => ({ type: 'setHostMode', at, mode: 'human' });
const tick = (at: number): Action => ({ type: 'timeout', at, random: 0 });
const submit = (at: number, text: string, by = 'p1'): Action => ({ type: 'submitAnswer', at, by, text });
const failed = (at: number, playerId = 'p1'): Action => ({ type: 'judgeFailed', at, playerId });
const clip = (kind: 'audio' | 'video'): ContentItem => ({ kind, src: `${kind}.bin`, placement: 'screen', waitForFinish: true });

/** Табло партии автоведущего с одной темой из этих вопросов; ход у p1, шаг начат в 1. */
function board(questions: Question[], players = 3, before: Action[] = []): State {
  const pack = { ...started().game!.pack, rounds: [
    { name: 'Р', kind: 'standard' as const, themes: [{ name: 'Т', questions: [...questions, question(900, 'последний')] }] },
    { name: 'Ф', kind: 'final' as const, themes: [{ name: 'Ф', questions: [question(0, 'F')] }] },
  ] };
  return run(lobbyWith(players), auto(), ...before, { type: 'startGame', at: 0, pack, random: 0 }, { type: 'next', at: 1 });
}
const pick = (questionIndex = 0, at = 2): Action => ({ type: 'pick', at, by: 'p1', themeIndex: 0, questionIndex });

/** Один срок сервера: «время вышло» или ход автоведущего, что раньше, — как в RoomService. */
function step(state: State, random = 0): { state: State; at: number } | null {
  const deadline = nextDeadline(state);
  const move = autoHostMove(state, random);
  const at = Math.min(deadline?.at ?? Infinity, move?.at ?? Infinity);
  if (at === Infinity) return null;
  const action: Action = move && move.at < (deadline?.at ?? Infinity) ? { ...move.move, at } : { type: 'timeout', at, random };
  return { state: must(reduce(state, action)), at };
}
/** Сроки подряд, пока шаг не станет `kind`. */
function until(state: State, kind: string): { state: State; at: number } {
  let current = { state, at: 0 };
  for (let i = 0; i < 20; i++) {
    if (stepOf(current.state) === kind) return current;
    const next = step(current.state);
    if (!next) break;
    current = next;
  }
  throw new Error(`step ${kind} not reached, got ${stepOf(current.state)}`);
}
const stepOf = ({ phase }: State) => (phase.kind === 'question' || phase.kind === 'final' ? phase.step.kind : phase.kind);
/** Отвечает p1. */
const answering = (extra: Partial<Question> = {}) => {
  const opened = until(run(board([question(300, 'Q', extra)]), pick()), 'open');
  return until(run(opened.state, { type: 'buzz', at: opened.at + 100, playerId: 'p1' }), 'answering');
};

describe('режим и настройки', () => {
  it('сохранённая комната прежней версии читается: ведёт человек', () => {
    const { hostMode, idleSettings, stepAt, revealShownAt, ...old } = inQuestion();
    expect([hostMode, idleSettings, stepAt, revealShownAt]).toHaveLength(4);
    expect(State.parse(old)).toMatchObject({ hostMode: 'human', settings: TEST_SETTINGS, idleSettings: AUTO_SETTINGS });
    expect(autoHostMove(State.parse(old))).toBeNull();
  });

  it('у каждого режима свои значения, туда и обратно они возвращаются', () => {
    const settings = { ...DEFAULT_SETTINGS, answerSec: 45, openButtons: 'host' as const, questionTimer: 'now' as const };
    const state = run(inQuestion(), auto(5), { type: 'updateSettings', at: 6, settings });
    // кнопки у автоведущего открываются сами, отсчёт — после показа
    expect(state.settings).toEqual({ ...settings, openButtons: 'auto', questionTimer: 'afterShow' });
    expect(run(state, human(7)).settings).toEqual(TEST_SETTINGS);
    expect(run(state, human(7), auto(8)).settings.answerSec).toBe(45);
    expect(AUTO_SETTINGS).toEqual({ ...DEFAULT_SETTINGS, answerSec: 30, questionTimer: 'afterShow' });
  });

  it('смена режима не меняет счёт, шаг и историю отмены; ход считается от неё', () => {
    const before = run(started(), { type: 'adjustScore', at: 1, playerId: 'p1', score: 500 });
    const after = run(before, auto(7000));
    expect(after).toMatchObject({ phase: before.phase, players: before.players, game: before.game });
    expect(autoHostMove(after)?.at).toBe(12_000);
  });

  it('отмена возвращает управление человеку, а без истории ничего не меняет', () => {
    const state = run(started(), auto(1));
    expect(reduce(state, { type: 'undo', at: 2 })).toEqual({ ok: false, error: { code: 'nothing_to_undo' } });
    const undone = run(state, { type: 'next', at: 3 }, { type: 'undo', at: 4 });
    expect(undone).toMatchObject({ hostMode: 'human', settings: TEST_SETTINGS, phase: { kind: 'roundIntro' } });
  });

  it('закрытый пульт автоведущего не останавливает', () => {
    const state = run(started(), auto(1));
    expect(run(state, { type: 'setHostConnected', at: 2, connected: false })).toBe(state);
  });

  it('начало шага не сдвигают оценка, подключение и поздняя кнопка', () => {
    const revealed = run(answering().state, submit(60_000, 'ответ Q'));
    expect(revealed.stepAt).toBe(60_000);
    const later = run(revealed, { type: 'adjustScore', at: 61_000, playerId: 'p2', score: 5 },
      { type: 'setConnected', at: 61_000, id: 'p2', connected: false });
    expect(later.stepAt).toBe(60_000);
    const open = answering();
    expect(run(open.state, { type: 'buzz', at: open.at + 500, playerId: 'p2' }).stepAt).toBe(open.at);
  });
});

describe('проверка письменного ответа', () => {
  const q = question(100, 'Q', { answers: ['Ёлка', '«Война и мир»', '-5'], wrongAnswers: ['Сосна'] });
  it.each([
    ['елка.', true], ['  ЁЛКА ', true], ['война  и мир', true], ['Война-и-мир!', true], ['−5', true],
    ['сосна', false], ['', false], ['   ', false],
    ['ель', null], ['5', null], ['?!', null],
  ])('«%s» → %s', (answer, verdict) => {
    expect(checkAnswer(q, answer, 'auto')).toBe(verdict);
    expect(checkAnswer(q, answer, 'human')).toBeNull();
  });

  it('пустой ответ пакета совпадением не считается', () => {
    expect(checkAnswer(question(100, 'Q', { answers: [''], wrongAnswers: [] }), 'что-то', 'auto')).toBeNull();
  });
});

describe('письменный ответ после нажатия', () => {
  it('совпал — очки сразу, текст в итогах и логе', () => {
    const state = run(answering().state, submit(60_000, ' Ответ q '));
    expect(state).toMatchObject({ phase: { step: { kind: 'reveal' }, results: [{ playerId: 'p1', correct: true, delta: 300, answer: 'Ответ q' }] } });
    expect(state.game?.answers).toMatchObject([{ text: 'Ответ q', correct: true }]);
    expect(run(answering().state, submit(60_000, 'не так')).players[0]?.score).toBe(-300);
  });

  it('не совпал — ждёт модель, а после её сбоя человека: виден всем, отсчётов и ходов нет, после вердикта игра продолжается', () => {
    const checking = run(answering().state, submit(60_000, 'почти'));
    const state = run(checking, failed(61_000));
    for (const [current, waitsForHost] of [[checking, false], [state, true]] as const) {
      expect(nextDeadline(current)).toBeNull();
      expect(autoHostMove(current)).toBeNull();
      for (const view of [toScreenView(current, 0), toHostView(current, 0), toPlayerView(current, 'p2', 0)]) {
        expect(view?.phase).toMatchObject({ step: { kind: 'answering' }, answerText: 'почти', waitsForHost, timer: null });
      }
    }
    expect(reduce(state, submit(60_001, 'ещё'))).toMatchObject({ error: { code: 'wrong_phase' } });
    const judged = run(state, { type: 'judge', at: 70_000, correct: true });
    expect(judged.phase).toMatchObject({ results: [{ answer: 'почти', correct: true }] });
    expect(autoHostMove(judged)?.move.type).toBe('next');
  });

  it('отказы: чужой ход, варианты, человек за пультом, никто не отвечает', () => {
    const { state, at } = answering();
    const code = (from: State, action: Action) => {
      const result = reduce(from, action);
      return result.ok ? null : result.error.code;
    };
    expect(code(state, submit(at, 'а', 'p2'))).toBe('not_your_turn');
    expect(code(run(state, human(at)), submit(at, 'а'))).toBe('wrong_phase');
    expect(code(board([question(1, 'Q')]), submit(at, 'а'))).toBe('wrong_phase');
    const options = ['А', 'Б'].map((label) => ({ label, item: { kind: 'text' as const, text: label, placement: 'screen' as const } }));
    const withOptions = answering({ options, answers: ['А'] });
    expect(code(withOptions.state, submit(at, 'а'))).toBe('wrong_phase');
    // невыбранный вариант — тоже неверно
    expect(step(withOptions.state)?.state.players[0]?.score).toBe(-300);
  });

  it('время вышло: ещё 2 секунды на ответ в пути, потом неверно', () => {
    const { state, at } = answering();
    expect(autoHostMove(state)).toEqual({ at: at + 32_000, move: { type: 'judge', correct: false } });
    expect(toPlayerView(state, 'p1', 0)?.phase).toMatchObject({ controls: { kind: 'submitAnswer' }, timer: { startedAt: at, durationMs: 30_000 } });
    expect(toPlayerView(state, 'p2', 0)?.phase).toMatchObject({ controls: { kind: 'none' } });
  });

  it('управление вернули посреди ответа вслух: время на письменный ответ — заново', () => {
    const state = run(answering().state, human(60_000), auto(90_000));
    expect(autoHostMove(state)?.at).toBe(90_000 + 32_000);
  });
});

describe('ответы для модели', () => {
  it('нажавший: вопрос, тема и ответ; ключ меняется с ответом; после вердикта, сбоя и у человека — пусто', () => {
    const state = run(answering().state, submit(60_000, 'почти'));
    const [pending] = pendingAnswers(state);
    expect(pendingAnswers(state)).toMatchObject([{ playerId: 'p1', theme: 'Т', answer: 'почти', question: { price: 300 } }]);
    expect(pendingAnswers(run(answering().state, submit(60_000, 'другое')))[0]?.key).not.toBe(pending?.key);
    expect(pendingAnswers(run(state, { type: 'judge', at: 61_000, correct: false }))).toEqual([]);
    expect(pendingAnswers(run(state, failed(61_000)))).toEqual([]);
    expect(pendingAnswers(run(state, human(61_000)))).toEqual([]);
    // совпавший и пустой модель не видит
    for (const text of ['ответ q', 'не так', ' ']) expect(pendingAnswers(run(answering().state, submit(60_000, text)))).toEqual([]);
  });

  it('сбой не к месту — `wrong_phase`; сбой одного ответа не мешает следующему', () => {
    const state = run(answering().state, submit(60_000, 'почти'));
    const wrong = { error: { code: 'wrong_phase' } };
    expect(reduce(state, failed(61_000, 'p2'))).toMatchObject(wrong);
    expect(reduce(run(state, failed(61_000)), failed(62_000))).toMatchObject(wrong);
    expect(reduce(run(state, human(61_000)), failed(62_000))).toMatchObject(wrong);
    const reopened = run(state, failed(61_000), { type: 'judge', at: 62_000, correct: false }, { type: 'buzz', at: 63_000, playerId: 'p2' });
    const next = until(reopened, 'answering');
    expect(pendingAnswers(run(next.state, submit(64_000, 'почти', 'p2')))).toMatchObject([{ playerId: 'p2' }]);
  });

  it('причина вердикта видна только ведущему, отмена возвращает ответ на проверку', () => {
    const state = run(answering().state, submit(60_000, 'почти'), { type: 'judge', at: 61_000, correct: false, reason: 'правильно — Q' });
    expect(toHostView(state, 0).phase).toMatchObject({ results: [{ reason: 'правильно — Q' }] });
    for (const view of [toScreenView(state, 0), toPlayerView(state, 'p1', 0)]) expect(JSON.stringify(view)).not.toContain('правильно — Q');
    expect(pendingAnswers(run(state, { type: 'undo', at: 62_000 }, auto(63_000)))).toHaveLength(1);
  });

  const text = (at: number, playerId: string, answer: string): Action => ({ type: 'groupAnswer', at, playerId, text: answer });

  it('групповой вопрос: каждый спорный ответ отдельно, причина — только ведущему и до замены вердикта', () => {
    const { state, at } = until(run(board([question(100, 'Q', { type: 'forAll' })]), pick()), 'groupAnswer');
    const sent = run(state, text(at, 'p1', 'ответ q'), text(at, 'p2', 'раз'), text(at, 'p3', 'два'));
    expect(pendingAnswers(sent)).toMatchObject([{ playerId: 'p2', answer: 'раз' }, { playerId: 'p3', answer: 'два' }]);
    const one = run(sent, failed(at, 'p3'), { type: 'groupJudge', at, playerId: 'p2', correct: true, reason: 'синоним' });
    expect(pendingAnswers(one)).toEqual([]);
    expect(toHostView(one, 0).phase).toMatchObject({ waitsForHost: true, entries: [{}, { verdict: true, reason: 'синоним' }, { verdict: null }] });
    expect(JSON.stringify(toScreenView(one, 0))).not.toContain('синоним');
    const byHand = run(one, { type: 'groupJudge', at, playerId: 'p2', correct: false });
    expect(JSON.stringify(toHostView(byHand, 0))).not.toContain('синоним');
    const revealed = run(one, { type: 'groupJudge', at, playerId: 'p3', correct: false }, { type: 'next', at });
    expect(toHostView(revealed, 0).phase).toMatchObject({ results: [{}, { playerId: 'p2', reason: 'синоним' }, {}] });
    expect(JSON.stringify(toScreenView(revealed, 0))).not.toContain('синоним');
  });

  it('финал: спорные ответы; сданные при человеке сверяются с пакетом, как только ведёт программа', () => {
    let state = board([question(100, 'Q')], 2);
    for (const playerId of ['p1', 'p2']) state = run(state, { type: 'adjustScore', at: 3, playerId, score: 100 });
    state = run(state, human(4), { type: 'skipRound', at: 5 }, { type: 'groupStake', at: 6, playerId: 'p1', amount: 10 }, { type: 'groupStake', at: 6, playerId: 'p2', amount: 10 });
    state = run(state, text(7, 'p1', 'ответ f'), text(7, 'p2', 'спорно'));
    expect(state.phase).toMatchObject({ step: { kind: 'judge' }, verdicts: {} });
    const judged = run(state, { type: 'groupJudge', at: 8, playerId: 'p1', correct: false }, auto(9));
    // вердикт человека программа не меняет
    expect(judged.phase).toMatchObject({ verdicts: { p1: false } });
    const checked = run(state, auto(9));
    expect(checked.phase).toMatchObject({ verdicts: { p1: true } });
    expect(pendingAnswers(checked)).toMatchObject([{ playerId: 'p2', theme: 'Ф', answer: 'спорно' }]);
    expect(toScreenView(run(checked, failed(10, 'p2')), 0).phase).toMatchObject({ waitsForHost: true });
  });
});

describe('выбор вопроса с телефона', () => {
  it('только при автоведущем, на табло и от того, чей ход', () => {
    const state = board([question(100, 'Q')]);
    expect(reduce(state, { ...pick(), by: 'p2' } as Action)).toMatchObject({ error: { code: 'not_your_turn' } });
    expect(reduce(run(state, human()), pick())).toMatchObject({ error: { code: 'wrong_phase' } });
    expect(reduce(run(state, pick()), pick(1))).toMatchObject({ error: { code: 'wrong_phase' } });
    expect(run(state, pick()).phase.kind).toBe('question');
  });
});

describe('ходы автоведущего', () => {
  it('лобби и итоги — ходов нет; заставка — 5 с; табло — время хода, без выбирающего 3 с', () => {
    expect(autoHostMove(run(lobbyWith(2), auto()))).toBeNull();
    const intro = run(started(), auto(100));
    expect(autoHostMove(intro, 0.5)).toEqual({ at: 5100, move: { type: 'next', random: 0.5 } });
    expect(autoHostMove(run(intro, { type: 'finishGame', at: 200 }))).toBeNull();
    const state = board([question(100, 'Q')]);
    expect(autoHostMove(state, 0.99)).toEqual({ at: 30_001, move: { type: 'pick', themeIndex: 0, questionIndex: 1 } });
    expect(toScreenView(state, 0).phase).toMatchObject({ timer: { startedAt: 1, durationMs: 30_000 } });
    const alone = { ...state, game: { ...state.game!, chooserId: null } };
    expect(autoHostMove(alone)?.at).toBe(3001);
    expect(toScreenView(alone, 0).phase).toMatchObject({ timer: null });
  });

  it('никто не нажал: через 2 с после отсчёта показ ответа; его держим 5 с и пока не прочитан текст', () => {
    const opened = until(run(board([question(100, 'Q', { answerContent: [{ kind: 'text', text: 'т'.repeat(200), placement: 'screen' }] })]), pick()), 'open');
    expect(autoHostMove(opened.state)).toBeNull();
    const timedOut = step(opened.state)!;
    expect(timedOut.at).toBe(opened.at + 20_000);
    expect(autoHostMove(timedOut.state)).toEqual({ at: timedOut.at + 2000, move: { type: 'reveal' } });
    const revealed = step(timedOut.state)!;
    expect(autoHostMove(revealed.state)?.at).toBeGreaterThan(revealed.at + 10_000);
    expect(autoHostMove(run(revealed.state))?.move.type).toBe('next');
  });

  it('все ошиблись: показ ответа через 1,5 с', () => {
    const wrong = run(board([question(100, 'Q', { type: 'noRisk' })]), pick(), submit(60_000, 'не так'));
    expect(autoHostMove(wrong)).toEqual({ at: 61_500, move: { type: 'reveal' } });
  });

  it('кот: случайный получатель и минимальная цена по времени хода', () => {
    const given = run(board([question(100, 'Q', { type: 'secret', priceRange: { min: 50, max: 200, step: 50 } })]), pick());
    expect(autoHostMove(given, 0.99)).toEqual({ at: 30_002, move: { type: 'giveSecret', targetId: 'p3' } });
    const pricing = step(given)!;
    expect(autoHostMove(pricing.state)).toEqual({ at: 60_002, move: { type: 'choosePrice', price: 50 } });
    expect(toPlayerView(pricing.state, 'p1', 0)?.phase).toMatchObject({ timer: { durationMs: 30_000 } });
  });

  it('групповой вопрос: спорный ответ после сбоя модели ждёт человека и до раскрытия никому не виден', () => {
    const { state, at } = until(run(board([question(100, 'Q', { type: 'forAll' })], 2), pick()), 'groupAnswer');
    const sent = run(state, { type: 'groupAnswer', at, playerId: 'p1', text: 'ответ q' }, { type: 'groupAnswer', at: at + 1, playerId: 'p2', text: 'спорно' }, failed(at + 1, 'p2'));
    expect(sent.phase).toMatchObject({ step: { kind: 'groupJudge' }, group: { verdicts: { p1: true } } });
    expect(autoHostMove(sent)).toBeNull();
    for (const view of [toScreenView(sent, 0), toPlayerView(sent, 'p1', 0)]) {
      expect(view?.phase).toMatchObject({ waitsForHost: true });
      expect(JSON.stringify(view)).not.toContain('спорно');
    }
    const judged = run(sent, { type: 'groupJudge', at: at + 500, playerId: 'p2', correct: false });
    expect(autoHostMove(judged)?.at).toBe(at + 1501);
    expect(stepOf(step(judged)!.state)).toBe('reveal');
  });
});

describe('показ со звуком и видео', () => {
  const screen: Action = { type: 'setScreenConnected', at: 0, connected: true };

  it('экран молчит о конце вопроса — через 3 минуты он считается показанным', () => {
    const state = run(board([question(100, 'Q', { content: [clip('video')] })], 3, [screen]), pick(), tick(1502));
    expect(nextDeadline(state)).toEqual({ at: 2 + MAX_SHOW_MS });
    expect(stepOf(until(state, 'open').state)).toBe('open');
    // человек ждёт сколько угодно
    expect(nextDeadline(run(state, human(2000)))).toBeNull();
  });

  it('ответ держим, пока экран не доиграл его звук, но не дольше 3 минут', () => {
    const opened = until(run(board([question(100, 'Q', { answerContent: [clip('audio')] })], 3, [screen]), pick()), 'open');
    const state = run(opened.state, { type: 'reveal', at: 40_000 });
    expect(autoHostMove(state)).toBeNull();
    expect(nextDeadline(state)).toEqual({ at: 40_000 + MAX_SHOW_MS });
    expect(autoHostMove(run(state, { type: 'questionShown', at: 41_000 }))?.at).toBe(45_000);
    expect(autoHostMove(run(state, { type: 'questionShown', at: 60_000 }))?.at).toBe(60_000);
    expect(autoHostMove(run(state, { ...screen, connected: false, at: 61_000 } as Action))?.at).toBe(61_000);
  });
});

it('кот без вопроса: ответа на экране нет, его звук не ждём, даже если прошлый ответ пропустили недослушанным', () => {
  const answerContent = [clip('audio')];
  const start = run(board([question(100, 'Q', { answerContent }), question(200, 'Кот', { type: 'secretNoQuestion', answerContent })]),
    { type: 'setScreenConnected', at: 1, connected: true }, pick(), { type: 'reveal', at: 10_000 });
  expect(start.revealShownAt).toBeNull();
  const given = run(start, { type: 'next', at: 11_000 }, pick(1, 12_000), { type: 'giveSecret', at: 13_000, by: 'p1', targetId: 'p2' });
  expect(stepOf(given)).toBe('reveal');
  expect(autoHostMove(given)).toMatchObject({ at: 18_000, move: { type: 'next' } });
});

it('партия без ведущего доходит от старта до итогов', () => {
  const types = ['simple', 'secret', 'stake', 'forAll', 'stakeAll', 'noRisk'] as const;
  let state = run(board(types.map((type) => question(100, type, { type })), 3),
    ...['p1', 'p2', 'p3'].map((playerId): Action => ({ type: 'adjustScore', at: 1, playerId, score: 1000 })));
  const seen = new Set<string>();
  let at = 1;
  /** Что игроки делают сами, как только шаг начался. Остальное — по срокам. */
  function play(): Action[] {
    const { phase, game } = state;
    if (phase.kind === 'board' && game!.played.length < types.length) return [{ type: 'pick', at, by: game!.chooserId!, themeIndex: 0, questionIndex: game!.played.length }];
    if (phase.kind === 'final' && phase.step.kind === 'answer') return phase.participants.map((playerId) => ({ type: 'groupAnswer', at, playerId, text: 'ответ F' }));
    if (phase.kind !== 'question') return [];
    if (phase.step.kind === 'open' && phase.step.buzzes.length === 0 && !phase.step.buzzTimedOut) return [{ type: 'buzz', at, playerId: 'p2' }];
    if (phase.step.kind === 'answering') return [submit(at, 'не так', phase.step.playerId)];
    if (phase.step.kind === 'groupAnswer') return phase.group!.participants.map((playerId) => ({ type: 'groupAnswer', at, playerId, text: 'не так' }));
    return [];
  }
  for (let i = 0; i < 300 && state.phase.kind !== 'finished'; i++) {
    seen.add(stepOf(state));
    for (const action of play()) {
      const result = reduce(state, action);
      if (result.ok) state = result.state;
    }
    seen.add(stepOf(state));
    const next = step(state);
    if (!next) throw new Error(`stuck at ${stepOf(state)}`);
    expect(next.at).toBeGreaterThanOrEqual(at - 2000);
    at = Math.max(at, next.at);
    state = next.state;
  }
  expect(state.phase.kind).toBe('finished');
  for (const kind of ['open', 'answering', 'secretGive', 'stake', 'groupStake', 'groupAnswer', 'groupReveal', 'awaitReveal', 'reveal', 'judge']) expect(seen).toContain(kind);
});
