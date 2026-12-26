import { describe, expect, it } from 'vitest';
import { Action } from './actions.ts';
import { BUZZ_WINDOW_MS } from './config.ts';
import { reduce } from './reduce.ts';
import { DEFAULT_SETTINGS, GameSettings, State, type GameSettings as Settings } from './state.ts';
import { introOver, lobbyWith, must, question, run, samplePack, started, TEST_SETTINGS } from './testing.ts';
import { nextDeadline } from './timers.ts';
import { toHostView, toPlayerView, toScreenView } from './views.ts';

const withSettings = (patch: Partial<Settings>): Settings => ({ ...TEST_SETTINGS, ...patch });

/** Табло раунда 1 (вышло на него в момент 1) с заданными настройками. */
function board(patch: Partial<Settings>, count = 3): State {
  return run(
    lobbyWith(count),
    { type: 'updateSettings', at: 0, settings: withSettings(patch) },
    { type: 'startGame', at: 0, pack: samplePack(), random: 0 },
    { type: 'next', at: 1 },
  );
}

const pick = (state: State, themeIndex = 0, questionIndex = 0) => run(state, { type: 'pick', at: 2, themeIndex, questionIndex });
const code = (state: State, action: Action) => {
  const result = reduce(state, action);
  return result.ok ? 'ok' : result.error.code;
};
const step = (state: State) => (state.phase.kind === 'question' ? state.phase.step : null);
/** p1 нажал и ответил (верно/неверно) в вопросе 0:0. */
function judged(patch: Partial<Settings>, correct: boolean, count = 3): State {
  return run(
    pick(board(patch, count)),
    { type: 'openButtons', at: 1000 },
    { type: 'buzz', at: 1100, playerId: 'p1' },
    { type: 'timeout', at: 1200, random: 0 },
    { type: 'judge', at: 2000, correct },
  );
}

/** Ошиблись оба игрока: вопрос ждёт показа ответа. */
const everyoneWrong = () => run(
  judged({}, false, 2),
  { type: 'buzz', at: 2100, playerId: 'p2' },
  { type: 'timeout', at: 2200, random: 0 },
  { type: 'judge', at: 2300, correct: false },
);

describe('GameSettings и updateSettings', () => {
  it('меняет настройки в лобби и в игре, resetToLobby их сохраняет', () => {
    const custom = withSettings({ buzzSec: 3 });
    const state = run(lobbyWith(1), { type: 'updateSettings', at: 0, settings: custom });
    expect(state.settings).toEqual(custom);
    expect(run(started(), { type: 'updateSettings', at: 0, settings: custom }).settings).toEqual(custom);
    const again = run(state, { type: 'startGame', at: 0, pack: samplePack(), random: 0 }, { type: 'skipRound', at: 1 });
    expect(again.phase.kind).toBe('roundIntro');
    expect(again.settings).toEqual(custom);
  });

  it('схема: границы значений, старое состояние без settings получает значения по умолчанию', () => {
    expect(GameSettings.safeParse(DEFAULT_SETTINGS).success).toBe(true);
    for (const patch of [{ buzzSec: 0 }, { answerSec: 4 }, { specialSec: 4 }, { roundMin: 181 }, { finalAnswerSec: 9 }, { buzzSec: 1.5 }, { answerOrder: 'x' }]) {
      expect(GameSettings.safeParse({ ...DEFAULT_SETTINGS, ...patch }).success).toBe(false);
    }
    expect(Action.safeParse({ type: 'updateSettings', at: 0, settings: { ...DEFAULT_SETTINGS, stakeSec: 1 } }).success).toBe(false);
    const legacy: Record<string, unknown> = { ...lobbyWith(1) };
    delete legacy.settings;
    expect(State.parse(legacy).settings).toEqual(DEFAULT_SETTINGS);
    const withoutOrder: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    delete withoutOrder.answerOrder;
    expect(GameSettings.parse(withoutOrder).answerOrder).toBe('rebuzz');
    expect(GameSettings.safeParse({ ...DEFAULT_SETTINGS, answerOrder: 'x' }).success).toBe(false);
    const oldGame: Record<string, unknown> = { ...started().game };
    delete oldGame.roundStartedAt;
    expect(State.parse({ ...started(), game: oldGame }).game?.roundStartedAt).toBeNull();
  });

  it('сохранённая игра без настройки панели показывает участников', () => {
    const state = started();
    const legacySettings: Record<string, unknown> = { ...state.settings };
    delete legacySettings.showScreenParticipants;
    expect(toScreenView(State.parse({ ...state, settings: legacySettings }), 0).showScreenParticipants).toBe(true);
  });
});

describe('updateSettings в игре: действует сразу', () => {
  it('переключает панель общего экрана независимо от показа счёта', () => {
    const state = board({ showPlayerScores: false });
    const hidden = run(state, { type: 'updateSettings', at: 2, settings: { ...state.settings, showScreenParticipants: false } });
    expect(toScreenView(hidden, 2)).toMatchObject({ showScreenParticipants: false, showPlayerScores: false });
    expect(toPlayerView(hidden, 'p1', 2)).not.toHaveProperty('showScreenParticipants');

    const shown = run(hidden, { type: 'updateSettings', at: 3, settings: { ...hidden.settings, showScreenParticipants: true } });
    expect(toScreenView(shown, 3)).toMatchObject({ showScreenParticipants: true, showPlayerScores: false });
  });

  it('окно кнопки удлиняется: прежний срок игнорируется, новый закрывает кнопки, таймер показывает новую длительность', () => {
    const open = run(pick(board({ buzzSec: 5 })), { type: 'openButtons', at: 1000 });
    const longer = run(open, { type: 'updateSettings', at: 4000, settings: withSettings({ buzzSec: 10 }) });
    expect(nextDeadline(longer)).toEqual({ at: 11000 });
    expect(toHostView(longer, 4000).phase).toMatchObject({ timer: { startedAt: 1000, durationMs: 10000 } });
    expect(step(run(longer, { type: 'timeout', at: 6000, random: 0 }))?.kind).toBe('open');
    expect(step(run(longer, { type: 'timeout', at: 11000, random: 0 }))).toMatchObject({ kind: 'open', buzzTimedOut: true });
  });

  it('время раунда ниже прошедшего: срок уже наступил, timeout сразу завершает раунд', () => {
    const late = run(board({ roundMin: 60 }), { type: 'updateSettings', at: 20 * 60000, settings: withSettings({ roundMin: 10 }) });
    expect(nextDeadline(late)?.at).toBeLessThan(20 * 60000);
    const ended = run(late, { type: 'timeout', at: 20 * 60000, random: 0 });
    expect(ended.phase.kind).toBe('roundIntro');
  });

  it('смена настроек не попадает в историю: undo откатывает прежнее действие, настройки остаются', () => {
    const picked = pick(board({}));
    const changed = run(picked, { type: 'updateSettings', at: 3, settings: withSettings({ showPlayerScores: false }) });
    expect(changed.game?.history).toEqual(picked.game?.history);
    const undone = run(changed, { type: 'undo', at: 4 });
    expect(undone.phase.kind).toBe('board');
    expect(undone.settings.showPlayerScores).toBe(false);
  });
});

describe('awaitReveal: переходы', () => {
  it('после таймера игрок ещё может нажать; показ ответа закрывает приём нажатий', () => {
    const open = run(pick(board({ buzzSec: 3 })), { type: 'openButtons', at: 1000 });
    expect(step(run(open, { type: 'timeout', at: 3999, random: 0 }))?.kind).toBe('open');
    const expired = run(open, { type: 'timeout', at: 4000, random: 0 });
    expect(toPlayerView(expired, 'p1', 4000)?.phase)
      .toMatchObject({ step: { kind: 'open' }, button: 'open', timer: null, answers: null });
    expect(code(expired, { type: 'next', at: 4001 })).toBe('wrong_phase');
    expect(code(expired, { type: 'openButtons', at: 4001 })).toBe('wrong_phase');

    const late = run(expired, { type: 'buzz', at: 4100, playerId: 'p1' });
    const answering = run(late, { type: 'timeout', at: 4100 + BUZZ_WINDOW_MS, random: 0 });
    expect(step(answering)).toMatchObject({ kind: 'answering', playerId: 'p1' });

    const revealed = run(expired, { type: 'reveal', at: 4001 });
    expect(step(revealed)).toEqual({ kind: 'reveal' });
    expect(code(revealed, { type: 'buzz', at: 4002, playerId: 'p1' })).toBe('wrong_phase');
    expect(run(revealed, { type: 'next', at: 4002 }).phase.kind).toBe('board');
  });

  it('верно → сразу показ ответа', () => {
    const state = judged({}, true);
    expect(step(state)).toEqual({ kind: 'reveal' });
    expect(state.players[0]?.score).toBe(100);
    expect(state.game?.chooserId).toBe('p1');
  });

  it('неверно в обычном вопросе: кнопки снова открыты, в awaitReveal не попадаем', () => {
    expect(step(judged({}, false))?.kind).toBe('open');
  });

  it('выбыли все → awaitReveal allWrong', () => {
    expect(step(everyoneWrong())).toEqual({ kind: 'awaitReveal', reason: 'allWrong' });
  });

  it('соло-вопрос (noRisk): неверно → awaitReveal wrong, верно → reveal', () => {
    const pack = {
      ...samplePack(),
      rounds: [{ name: 'Р', kind: 'standard' as const, themes: [{ name: 'Т', questions: [question(200, 'Q', { type: 'noRisk' })] }] }],
    };
    const solo = (correct: boolean) =>
      run(
        lobbyWith(2),
        { type: 'startGame', at: 0, pack, random: 0 },
        { type: 'next', at: 1 },
        { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 },
        { type: 'judge', at: 3, correct },
      );
    expect(step(solo(false))).toEqual({ kind: 'awaitReveal', reason: 'wrong' });
    expect(step(solo(true))).toEqual({ kind: 'reveal' });
  });

  it('ручной reveal работает из reading, open, answering и awaitReveal', () => {
    const reading = pick(board({}));
    const open = run(reading, { type: 'openButtons', at: 1000 });
    const answering = run(open, { type: 'buzz', at: 1100, playerId: 'p1' }, { type: 'timeout', at: 1200, random: 0 });
    for (const state of [reading, open, answering, everyoneWrong()]) {
      expect(step(run(state, { type: 'reveal', at: 5000 }))).toEqual({ kind: 'reveal' });
    }
    expect(code(run(judged({}, true), { type: 'next', at: 2 }), { type: 'reveal', at: 3 })).toBe('wrong_phase');
  });

  it('undo после верного возвращает answering и счёт', () => {
    const state = run(judged({}, true), { type: 'undo', at: 3000 });
    expect(step(state)?.kind).toBe('answering');
    expect(state.players[0]?.score).toBe(0);
    expect(state.game?.chooserId).toBe('p1');
    expect(state.game?.stats.p1).toEqual({ correct: 0, wrong: 0 });
  });

  it('после таймера undo возвращает к чтению, а отмена показа открывает кнопки без нового таймера', () => {
    const noBuzz = run(pick(board({ buzzSec: 5 })), { type: 'openButtons', at: 1000 }, { type: 'timeout', at: 6000, random: 0 });
    expect(step(run(noBuzz, { type: 'undo', at: 7000 }))?.kind).toBe('reading');
    const revealed = run(noBuzz, { type: 'reveal', at: 6100 });
    const undone = run(revealed, { type: 'undo', at: 7000 });
    expect(step(undone)).toMatchObject({ kind: 'open', buzzTimedOut: true });
    expect(nextDeadline(undone)).toBeNull();
  });
});

describe('answerOrder: queue', () => {
  /** Вопрос 0:0 в режиме очереди: нажали p1, затем p2, отвечает p1. */
  function queued(count = 3): State {
    return run(
      pick(board({ answerOrder: 'queue' }, count)),
      { type: 'openButtons', at: 1000 },
      { type: 'buzz', at: 1100, playerId: 'p1' },
      { type: 'buzz', at: 1200, playerId: 'p2' },
      { type: 'timeout', at: 1100 + BUZZ_WINDOW_MS, random: 0 },
    );
  }

  it('после неверного отвечает следующий нажавший, кнопки не открываются', () => {
    const state = run(queued(), { type: 'judge', at: 2000, correct: false });
    expect(step(state)).toMatchObject({ kind: 'answering', playerId: 'p2', startedAt: 2000 });
    expect(toScreenView(queued(), 1500).phase).toMatchObject({ answeringId: 'p1', nextId: 'p2' });
    expect(toScreenView(state, 2000).phase).toMatchObject({ answeringId: 'p2', nextId: null, buzzes: [{ playerId: 'p1' }, { playerId: 'p2' }] });
  });

  it('нажатие во время чужого ответа встаёт в конец очереди', () => {
    const state = run(
      queued(),
      { type: 'buzz', at: 1500, playerId: 'p3' },
      { type: 'judge', at: 2000, correct: false },
      { type: 'judge', at: 2100, correct: false },
    );
    expect(step(state)).toMatchObject({ kind: 'answering', playerId: 'p3' });
  });

  it('очередь пуста, есть ненажимавшие → кнопки снова; выбыли все → allWrong', () => {
    const reopened = run(queued(), { type: 'judge', at: 2000, correct: false }, { type: 'judge', at: 2100, correct: false });
    expect(step(reopened)).toEqual({ kind: 'open', openedAt: 2100, buzzes: [] });
    const allOut = run(queued(2), { type: 'judge', at: 2000, correct: false }, { type: 'judge', at: 2100, correct: false });
    expect(step(allOut)).toEqual({ kind: 'awaitReveal', reason: 'allWrong' });
  });

  it('undo вердикта возвращает ответ предыдущего', () => {
    const state = run(queued(), { type: 'judge', at: 2000, correct: false }, { type: 'undo', at: 2100 });
    expect(step(state)).toMatchObject({ kind: 'answering', playerId: 'p1' });
    expect(state.players.find((player) => player.id === 'p1')?.score).toBe(0);
  });
});

describe('openButtons', () => {
  it('схема: без полей — host и задержка по умолчанию; задержка целая, не меньше 0', () => {
    const legacy: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    delete legacy.openButtons;
    delete legacy.openDelaySec;
    expect(GameSettings.parse(legacy)).toMatchObject({ openButtons: 'host', openDelaySec: DEFAULT_SETTINGS.openDelaySec });
    for (const openDelaySec of [-1, 1.5]) {
      expect(GameSettings.safeParse({ ...DEFAULT_SETTINGS, openDelaySec }).success).toBe(false);
    }
    expect(GameSettings.safeParse({ ...DEFAULT_SETTINGS, openDelaySec: 0 }).success).toBe(true);
  });

  it('host: у чтения нет срока, timeout ничего не меняет', () => {
    const reading = run(pick(board({})), introOver);
    expect(nextDeadline(reading)).toBeNull();
    expect(must(reduce(reading, { type: 'timeout', at: 999999, random: 0 }))).toBe(reading);
  });

  it('auto: кнопки открываются через openDelaySec от появления вопроса', () => {
    const reading = run(pick(board({ openButtons: 'auto', openDelaySec: 4 })), introOver, { type: 'buzz', at: 500, playerId: 'p2' });
    expect(nextDeadline(reading)).toEqual({ at: 5502 });
    expect(must(reduce(reading, { type: 'timeout', at: 5501, random: 0 }))).toBe(reading);
    expect(step(run(reading, { type: 'timeout', at: 5502, random: 0 }))).toEqual({
      kind: 'open', openedAt: 5502, buzzes: [],
    });
  });

  it('auto: ведущий открывает раньше, срок чтения пропадает', () => {
    const open = run(pick(board({ openButtons: 'auto', openDelaySec: 4 })), { type: 'openButtons', at: 1000 });
    expect(step(open)).toMatchObject({ kind: 'open', openedAt: 1000 });
    expect(nextDeadline(open)).toEqual({ at: 1000 + DEFAULT_SETTINGS.buzzSec * 1000 });
  });

  it('auto с задержкой 0: кнопки открываются сразу после показа темы и цены', () => {
    const reading = run(pick(board({ openButtons: 'auto', openDelaySec: 0 })), introOver);
    expect(nextDeadline(reading)).toEqual({ at: 1502 });
    expect(step(run(reading, { type: 'timeout', at: 1502, random: 0 }))).toEqual({ kind: 'open', openedAt: 1502, buzzes: [] });
  });

  it('без показа темы и цены вопрос виден сразу, задержка автооткрытия идёт от выбора; старые настройки — с показом', () => {
    const reading = pick(board({ showQuestionIntro: false, openButtons: 'auto', openDelaySec: 4 }));
    expect(toScreenView(reading, 2).phase).toMatchObject({ content: [{ text: 'Q1' }, { kind: 'image' }] });
    expect(nextDeadline(reading)).toEqual({ at: 4002 });
    const legacy: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    delete legacy.showQuestionIntro;
    expect(GameSettings.parse(legacy).showQuestionIntro).toBe(true);
  });

  it('undo, вернувший чтение, перезапускает отсчёт', () => {
    const open = run(pick(board({ openButtons: 'auto', openDelaySec: 4 })), { type: 'openButtons', at: 1000 });
    const undone = run(open, { type: 'undo', at: 9000 });
    // кнопки открыли ещё при показе темы и цены: вопрос уже видели, второй раз он не прячется
    expect(step(undone)).toEqual({ kind: 'reading', startedAt: 9000 });
    expect(nextDeadline(undone)).toEqual({ at: 13000 });
  });
});

describe('фальстарт', () => {
  it('нажатие во время чтения состояние не меняет: штраф считает телефон', () => {
    const reading = pick(board({}));
    expect(must(reduce(reading, { type: 'buzz', at: 500, playerId: 'p2' }))).toBe(reading);
    expect(toPlayerView(reading, 'p2', 500)?.phase).toMatchObject({ kind: 'question', button: 'closed' });
  });
});

describe('нестандартные таймеры', () => {
  it('вопрос одного игрока идёт по specialSec, а не по answerSec; без поля — по умолчанию', () => {
    const pack = {
      ...samplePack(),
      rounds: [{ name: 'Р', kind: 'standard' as const, themes: [{ name: 'Т', questions: [question(200, 'Q', { type: 'noRisk' })] }] }],
    };
    const solo = pick(run(
      lobbyWith(2),
      { type: 'updateSettings', at: 0, settings: withSettings({ answerSec: 7, specialSec: 45 }) },
      { type: 'startGame', at: 0, pack, random: 0 },
      { type: 'next', at: 1 },
    ));
    expect(toScreenView(solo, 0).phase).toMatchObject({ step: { kind: 'answering' }, timer: { durationMs: 45_000 } });
    const { specialSec, ...legacy } = DEFAULT_SETTINGS;
    expect(GameSettings.parse(legacy).specialSec).toBe(specialSec);
  });

  it('nextDeadline и timer во view берут buzzSec и answerSec из настроек', () => {
    const custom = { buzzSec: 12, answerSec: 40 };
    const open = run(pick(board(custom)), { type: 'openButtons', at: 1000 });
    expect(nextDeadline(open)).toEqual({ at: 13000 });
    expect(toScreenView(open, 0).phase).toMatchObject({ timer: { startedAt: 1000, durationMs: 12000 } });
    expect(toPlayerView(open, 'p1', 0)?.phase).toMatchObject({ timer: { durationMs: 12000 } });
    const buzzed = run(open, { type: 'buzz', at: 1100, playerId: 'p1' });
    expect(nextDeadline(buzzed)).toEqual({ at: 1100 + BUZZ_WINDOW_MS });
    const answering = run(buzzed, { type: 'timeout', at: 1200, random: 0 });
    expect(toHostView(answering, 0).phase).toMatchObject({ timer: { startedAt: 1200, durationMs: 40000 } });
    expect(step(run(open, { type: 'timeout', at: 13000, random: 0 }))).toMatchObject({ kind: 'open', buzzTimedOut: true });
    expect(step(run(open, { type: 'timeout', at: 12999, random: 0 }))?.kind).toBe('open');
    expect(code(run(open, { type: 'buzz', at: 12999, playerId: 'p1' }), { type: 'buzz', at: 13000, playerId: 'p2' })).toBe('ok');
  });

  it('старое сохранение после тайм-аута позволяет нажать только невыбывшим игрокам', () => {
    const state = pick(board({}));
    const restored = State.parse({ ...state, phase: { ...state.phase, excluded: ['p2'], step: { kind: 'awaitReveal', reason: 'noBuzz' } } });
    expect(toPlayerView(restored, 'p1', 3000)?.phase).toMatchObject({ step: { kind: 'open' }, button: 'open', timer: null });
    expect(toPlayerView(restored, 'p2', 3000)?.phase).toMatchObject({ button: 'excluded' });
    expect(code(restored, { type: 'buzz', at: 3000, playerId: 'p2' })).toBe('cannot_buzz');
    expect(step(run(restored, { type: 'buzz', at: 3000, playerId: 'p1' })))
      .toMatchObject({ kind: 'open', buzzTimedOut: true, buzzes: [{ playerId: 'p1', at: 3000 }] });
  });

  it('stakeSec: дедлайн хода ставки и timer во view', () => {
    const stakePack = {
      ...samplePack(),
      rounds: [{ name: 'Р', kind: 'standard' as const, themes: [{ name: 'Т', questions: [question(200, 'Q', { type: 'stake' })] }] }],
    };
    const state = run(
      lobbyWith(2),
      { type: 'updateSettings', at: 0, settings: withSettings({ stakeSec: 10 }) },
      { type: 'startGame', at: 0, pack: stakePack, random: 0 },
      { type: 'next', at: 1 },
      { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 },
    );
    expect(nextDeadline(state)).toEqual({ at: 10002 });
    expect(toScreenView(state, 0).phase).toMatchObject({ timer: { startedAt: 2, durationMs: 10000 } });
    expect(step(run(state, { type: 'timeout', at: 10001, random: 0 }))).toMatchObject({ kind: 'stake', turnStartedAt: 2 });
    expect(step(run(state, { type: 'timeout', at: 10002, random: 0 }))?.kind).not.toBe('stake');
  });

  it('финал: finalStakeSec, finalAnswerSec в nextDeadline и во view', () => {
    const settings = withSettings({ openButtons: 'auto', finalStakeSec: 15, finalAnswerSec: 20 });
    let state = run(
      lobbyWith(2),
      { type: 'updateSettings', at: 0, settings },
      { type: 'startGame', at: 0, pack: samplePack(), random: 0 },
      { type: 'adjustScore', at: 0, playerId: 'p1', score: 100 },
      { type: 'skipRound', at: 100 },
    );
    expect(state.phase).toMatchObject({ kind: 'final', step: { kind: 'stake', startedAt: 100 } });
    expect(nextDeadline(state)).toEqual({ at: 15100 });
    expect(toScreenView(state, 0).phase).toMatchObject({ timer: { startedAt: 100, durationMs: 15000 } });
    state = run(state, { type: 'groupStake', at: 200, playerId: 'p1', amount: 10 });
    expect(nextDeadline(state)).toEqual({ at: 20200 });
    expect(toHostView(state, 0).phase).toMatchObject({ timer: { startedAt: 200, durationMs: 20000 } });
  });
});

describe('время раунда', () => {
  it('табло: дедлайн = начало + roundMin, timeout до срока ничего не меняет, после — следующий раунд', () => {
    const state = board({ roundMin: 2 });
    expect(state.game?.roundStartedAt).toBe(1);
    expect(nextDeadline(state)).toEqual({ at: 1 + 120000 });
    expect(must(reduce(state, { type: 'timeout', at: 120000, random: 0 }))).toBe(state);
    const ended = run(state, { type: 'timeout', at: 120001, random: 0 });
    expect(ended.phase.kind).toBe('roundIntro');
    expect(ended.game?.roundIndex).toBe(3);
    expect(ended.game?.roundStartedAt).toBeNull();
    expect(nextDeadline(ended)).toBeNull();
    const playing = run(ended, { type: 'next', at: 130000 });
    expect(playing.game?.roundStartedAt).toBe(130000);
    expect(nextDeadline(playing)).toEqual({ at: 130000 + 120000 });
  });

  it('конец раунда не отменяется undo так, чтобы сломать игру: undo возвращает табло прежнего раунда', () => {
    const ended = run(board({ roundMin: 1 }), { type: 'timeout', at: 70000, random: 0 });
    const undone = run(ended, { type: 'undo', at: 71000 });
    expect(undone.phase.kind).toBe('board');
    expect(undone.game?.roundIndex).toBe(0);
  });

  it('roundMin 0 — без ограничения; в вопросе дедлайна раунда нет', () => {
    const unlimited = board({ roundMin: 0 });
    expect(nextDeadline(unlimited)).toBeNull();
    expect(toHostView(unlimited, 0)).toMatchObject({ roundTimer: null });
    expect(nextDeadline(run(pick(board({ roundMin: 1 })), introOver))).toBeNull();
  });

  it('вопрос доигрывается; next из reveal после срока → следующий раунд, до срока → табло', () => {
    const revealed = (at: number) => run(pick(board({ roundMin: 1 })), { type: 'reveal', at });
    expect(run(revealed(30000), { type: 'next', at: 30001 }).phase.kind).toBe('board');
    const late = run(revealed(80000), { type: 'next', at: 80001 });
    expect(late.phase.kind).toBe('roundIntro');
    expect(late.game?.roundIndex).toBe(3);
    expect(late.game?.played).toEqual([]);
  });

  it('финал не ограничивается: nextDeadline финала — таймер хода', () => {
    const state = run(
      lobbyWith(2),
      { type: 'updateSettings', at: 0, settings: withSettings({ roundMin: 1 }) },
      { type: 'startGame', at: 0, pack: samplePack(), random: 0 },
      { type: 'next', at: 1 },
      { type: 'adjustScore', at: 2, playerId: 'p1', score: 100 },
      { type: 'skipRound', at: 3 },
    );
    expect(state.phase.kind).toBe('final');
    expect(nextDeadline(state)).toEqual({ at: 3 + DEFAULT_SETTINGS.finalStakeSec * 1000 });
    expect(toHostView(state, 0)).toMatchObject({ roundTimer: null });
  });

  it('HostView.roundTimer: на табло и в вопросе, не в заставке', () => {
    const state = board({ roundMin: 3 });
    expect(toHostView(state, 0).roundTimer).toEqual({ startedAt: 1, durationMs: 180000, pausedAt: null });
    expect(toHostView(pick(state), 0).roundTimer).toEqual({ startedAt: 1, durationMs: 180000, pausedAt: null });
    expect(toHostView(run(lobbyWith(2), { type: 'startGame', at: 0, pack: samplePack(), random: 0 }), 0).roundTimer).toBeNull();
  });
});

describe('views до показа ответа', () => {
  it.each([
    { state: everyoneWrong(), kind: 'awaitReveal', button: 'closed' },
    {
      state: run(pick(board({ buzzSec: 5 })), { type: 'openButtons', at: 1000 }, { type: 'timeout', at: 6000, random: 0 }),
      kind: 'open',
      button: 'open',
    },
  ])('ответы и пояснения скрыты от экрана и игрока на шаге $kind', ({ state, kind, button }) => {
    const screen = toScreenView(state, 7000).phase;
    expect(screen).toMatchObject({ step: { kind }, answers: null, answerContent: null });
    const player = toPlayerView(state, 'p2', 7000)?.phase;
    expect(player).toMatchObject({ step: { kind }, answers: null, button });
    for (const view of [screen, player]) expect(JSON.stringify(view)).not.toMatch(/ответ Q1|СЕКРЕТНЫЙ|пояснение|Audio/);
    expect(toHostView(state, 7000).phase).toMatchObject({ step: { kind }, answers: ['ответ Q1'] });
  });

  it('результаты ответа (ScoreChanges) видны экрану', () => {
    expect(toScreenView(judged({}, true), 0).phase).toMatchObject({ results: [{ playerId: 'p1', correct: true, delta: 100 }] });
  });

  it('после reveal ответ открыт', () => {
    expect(toScreenView(judged({}, true), 0).phase).toMatchObject({ answers: ['ответ Q1'] });
  });

  it('настройки есть только у ведущего', () => {
    const state = board({ buzzSec: 9 });
    expect(toHostView(state, 0).settings.buzzSec).toBe(9);
    for (const view of [toScreenView(state, 0), toPlayerView(state, 'p1', 0)]) {
      expect(JSON.stringify(view)).not.toContain('buzzSec');
    }
  });
});
