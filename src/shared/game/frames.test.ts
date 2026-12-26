import { describe, expect, it } from 'vitest';
import type { ContentItem, Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { frameEnds } from './frames.ts';
import { reduce } from './reduce.ts';
import { Phase, type GameSettings, type State } from './state.ts';
import { introOver, lobbyWith, question, run, samplePack, TEST_SETTINGS } from './testing.ts';
import { nextDeadline } from './timers.ts';
import { toHostView, toPlayerView, toScreenView } from './views.ts';

const text = (value: string): ContentItem => ({ kind: 'text', text: value, placement: 'screen', waitForFinish: true });
const media = (kind: 'image' | 'audio' | 'video' | 'html', waitForFinish = true): ContentItem =>
  ({ kind, src: `${kind}.bin`, placement: 'screen', waitForFinish });
const image = media('image');
const three = [image, image, image];

const pick: Action = { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 };
const open: Action = { type: 'openButtons', at: 2000 };
const next: Action = { type: 'showFrames', at: 2100, all: false };
const all: Action = { type: 'showFrames', at: 2100, all: true };
const tick = (at: number): Action => ({ type: 'timeout', at, random: 0 });

/** Окно кнопки 6 с, ответ 30 с, ответ всех 60 с: на два и три кадра делятся нацело. */
function board(extra: Partial<Question>, settings: Partial<GameSettings> = {}): State {
  const pack = { ...samplePack(), rounds: [
    { name: 'Р', kind: 'standard' as const, themes: [{ name: 'Т', questions: [question(100, 'Q', { content: three, ...extra }), question(200, 'Q2')] }] },
  ] };
  return run(lobbyWith(2),
    { type: 'updateSettings', at: 0, settings: { ...TEST_SETTINGS, buzzSec: 6, answerSec: 30, specialSec: 30, finalAnswerSec: 60, ...settings } },
    { type: 'startGame', at: 0, pack, random: 0 }, { type: 'next', at: 1 });
}
const reading = (extra: Partial<Question> = {}) => run(board(extra), pick, introOver);
const shown = (state: State) => {
  const { phase } = toScreenView(state, 0);
  return phase.kind === 'question' ? phase.frames : undefined;
};
const reject = (state: State, action: Action) =>
  expect(reduce(state, action)).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });

describe('границы кадров', () => {
  it('каждое изображение — кадр, текст перед ним — в том же кадре, текст после последнего — отдельный', () => {
    expect(frameEnds([image, image])).toEqual([1, 2]);
    expect(frameEnds([text('Фильм?'), image, image, media('image', false)])).toEqual([2, 3, 4]);
    expect(frameEnds([image, image, text('Подсказка'), media('html')])).toEqual([1, 2, 4]);
  });

  it('кадров нет: одно изображение, изображения вместе, в очереди звук или видео', () => {
    for (const content of [[], [image], [text('Кто?'), image], [image, text('Подсказка')], [image, media('audio')],
      [media('image', false), image], [image, media('video'), image], [media('audio'), image, image]]) {
      expect(frameEnds(content)).toEqual([]);
    }
  });
});

describe('показ кадров', () => {
  it('в чтении кадр меняет только ведущий; на последнем «следующий» ничего не меняет', () => {
    const state = reading();
    expect(shown(state)).toEqual({ start: 0, end: 1 });
    expect(nextDeadline(state)).toBeNull();
    expect(shown(run(state, next))).toEqual({ start: 1, end: 2 });
    expect(shown(run(state, next, next, next))).toEqual({ start: 2, end: 3 });
    expect(shown(run(state, all, next))).toEqual({ start: 0, end: 3 });
  });

  it('при открытых кнопках три кадра делят отсчёт на трети, два — пополам', () => {
    let state = run(reading(), open);
    expect(nextDeadline(state)).toEqual({ at: 4000 });
    expect(shown(run(state, tick(3999)))).toEqual({ start: 0, end: 1 });
    state = run(state, tick(4000));
    expect(shown(state)).toEqual({ start: 1, end: 2 });
    expect(nextDeadline(state)).toEqual({ at: 6000 });
    state = run(state, tick(6000));
    expect(shown(state)).toEqual({ start: 2, end: 3 });
    expect(nextDeadline(state)).toEqual({ at: 8000 });
    expect(run(state, tick(8000)).phase).toMatchObject({ step: { kind: 'open', buzzTimedOut: true } });
    expect(nextDeadline(run(reading({ content: [image, image] }), open))).toEqual({ at: 5000 });
  });

  it('показанное раньше срока автосмена не повторяет', () => {
    expect(nextDeadline(run(reading(), open, next))).toEqual({ at: 6000 });
    expect(nextDeadline(run(reading(), next, next, open))).toEqual({ at: 8000 });
    expect(nextDeadline(run(reading(), open, all))).toEqual({ at: 8000 });
  });

  it('пока отвечает нажавший, кадр стоит; кнопки открылись снова — смена продолжается', () => {
    const answering = run(reading(), open, tick(4000), { type: 'buzz', at: 4100, playerId: 'p1' }, tick(4200));
    expect(answering.phase).toMatchObject({ step: { kind: 'answering' }, frame: 1 });
    expect(nextDeadline(answering)).toBeNull();
    const again = run(answering, { type: 'judge', at: 10_000, correct: false });
    expect(shown(again)).toEqual({ start: 1, end: 2 });
    expect(nextDeadline(again)).toEqual({ at: 14_000 });
  });

  it('без ведущего смена стоит вместе с отсчётом', () => {
    const paused = run(reading(), open, { type: 'setHostConnected', at: 3000, connected: false });
    expect(nextDeadline(paused)).toBeNull();
    expect(shown(run(paused, tick(4000)))).toEqual({ start: 0, end: 1 });
    expect(nextDeadline(run(paused, { type: 'setHostConnected', at: 9000, connected: true }))).toEqual({ at: 10_000 });
  });

  it('вопрос для всех делит время ответа и заканчивается по таймеру', () => {
    let state = run(reading({ type: 'forAll' }), open);
    for (const at of [22_000, 42_000, 62_000]) {
      expect(nextDeadline(state)).toEqual({ at });
      state = run(state, tick(at));
    }
    expect(state.phase).toMatchObject({ step: { kind: 'groupJudge' }, frame: 2 });
  });

  it('единственный отвечающий: кадры делят время ответа', () => {
    let state = run(board({ type: 'noRisk' }, { openButtons: 'auto' }), pick);
    expect(nextDeadline(state)).toEqual({ at: 10_002 });
    state = run(state, tick(10_002), tick(20_002));
    expect(shown(state)).toEqual({ start: 2, end: 3 });
    expect(nextDeadline(state)).toBeNull();
  });

  it('отмена возвращает кадр, который был до действия', () => {
    const state = run(reading(), next, open, tick(6000), { type: 'reveal', at: 6500 });
    expect(shown(state)).toBeNull();
    expect(shown(run(state, { type: 'undo', at: 7000 }))).toEqual({ start: 2, end: 3 });
    expect(shown(run(state, { type: 'undo', at: 7000 }, { type: 'undo', at: 7100 }))).toEqual({ start: 1, end: 2 });
  });

  it('отказ, если кадров нет, вопрос ещё скрыт или ответ уже показан', () => {
    reject(reading({ content: [image] }), next);
    reject(run(board({}), pick), next);
    reject(run(board({ type: 'stake' }), pick), all);
    reject(run(reading(), { type: 'reveal', at: 2000 }), all);
    reject(board({}), next);
  });

  it('кадры видят ведущий и экран, игрок — нет; сохранение без номера кадра читается', () => {
    const state = reading();
    expect(toHostView(state, 0).phase).toMatchObject({ frames: { start: 0, end: 1 } });
    expect(toPlayerView(state, 'p1', 0)?.phase).not.toHaveProperty('frames');
    expect(Phase.parse({ ...state.phase, frame: undefined })).toMatchObject({ frame: 0 });
  });
});
