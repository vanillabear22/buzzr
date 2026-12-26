import { describe, expect, it } from 'vitest';
import type { ContentItem, Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { DEFAULT_SETTINGS, type GameSettings, type State } from './state.ts';
import { introOver, lobbyWith, question, run, samplePack } from './testing.ts';
import { nextDeadline } from './timers.ts';
import { toHostView, toPlayerView, toScreenView } from './views.ts';

const text = (length: number): ContentItem => ({ kind: 'text', text: 'т'.repeat(length), placement: 'screen', waitForFinish: true });
const media = (kind: 'image' | 'audio' | 'video'): ContentItem => ({ kind, src: `${kind}.bin`, placement: 'screen', waitForFinish: true });

const pick: Action = { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 };
const open = (at: number): Action => ({ type: 'openButtons', at });
const tick = (at: number): Action => ({ type: 'timeout', at, random: 0 });
const shown = (at: number): Action => ({ type: 'questionShown', at });
const screen = (connected: boolean, at = 0): Action => ({ type: 'setScreenConnected', at, connected });
const host = (connected: boolean, at: number): Action => ({ type: 'setHostConnected', at, connected });

/** Вопрос на экране с момента 1502, окно кнопки 6 с, ответ 30 с, ответ всех 60 с. */
function reading(extra: Partial<Question>, settings: Partial<GameSettings> = {}, screens = true): State {
  const pack = { ...samplePack(), rounds: [
    { name: 'Р', kind: 'standard' as const, themes: [{ name: 'Т', questions: [question(100, 'Q', extra), question(200, 'Q2')] }] },
    { name: 'Ф', kind: 'final' as const, themes: [{ name: 'Т', questions: [question(0, 'F', extra)] }] },
  ] };
  return run(lobbyWith(2), screen(screens),
    { type: 'updateSettings', at: 0, settings: { ...DEFAULT_SETTINGS, questionTimer: 'afterShow', buzzSec: 6, answerSec: 30, specialSec: 30, finalAnswerSec: 60, ...settings } },
    { type: 'startGame', at: 0, pack, random: 0 }, { type: 'next', at: 1 }, pick, introOver);
}
const timer = (state: State) => {
  const { phase } = toScreenView(state, 0);
  return phase.kind === 'question' || phase.kind === 'final' ? phase.timer : undefined;
};
const step = (state: State) => (state.phase.kind === 'question' || state.phase.kind === 'final' ? state.phase.step.kind : state.phase.kind);

describe('время вопроса после показа', () => {
  it('отсчёт ждёт, пока прочитают текст: 20 знаков в секунду, картинка рядом времени не добавляет', () => {
    const state = run(reading({ content: [text(100), media('image')] }), open(2000));
    expect(timer(state)).toMatchObject({ startedAt: 1502 + 5000, durationMs: 6000 });
    expect(nextDeadline(state)).toEqual({ at: 12502 });
    // прочитали раньше, чем ведущий открыл кнопки, — ждать нечего
    expect(timer(run(reading({ content: [text(100)] }), open(9000)))).toMatchObject({ startedAt: 9000 });
  });

  it('видео ждём до конца: сообщает экран; кнопки при этом работают', () => {
    const state = run(reading({ content: [text(10), media('video')] }), open(2000));
    for (const view of [toScreenView(state, 0), toHostView(state, 0), toPlayerView(state, 'p1', 0)]) expect(view?.phase).toMatchObject({ timer: null });
    expect(nextDeadline(state)).toBeNull();
    expect(timer(run(state, shown(30000)))).toMatchObject({ startedAt: 30000 });
    // второй экран доиграл позже: отсчёт не начинается заново
    expect(timer(run(state, shown(30000), shown(31000)))).toMatchObject({ startedAt: 30000 });
    const answering = run(state, { type: 'buzz', at: 5000, playerId: 'p1' }, tick(5030));
    expect(timer(answering)).toMatchObject({ startedAt: 5030, durationMs: 30000 });
    // после неверного ответа видео продолжается, отсчёт снова ждёт
    expect(timer(run(answering, { type: 'judge', at: 6000, correct: false }))).toBeNull();
  });

  it('кнопки открывает ведущий — отсчёт с открытия, а вопрос одного игрока ждёт показа при любой настройке', () => {
    const byHost = { openButtons: 'host', questionTimer: 'now' } as const;
    expect(timer(run(reading({ content: [media('video')] }, byHost), open(2000)))).toMatchObject({ startedAt: 2000 });
    expect(nextDeadline(run(reading({ type: 'forAll', content: [text(100)] }, byHost), open(2000)))).toEqual({ at: 62000 });
    expect(timer(reading({ type: 'noRisk', content: [media('video')] }, byHost))).toBeNull();
  });

  it('автооткрытие считает задержку от конца показа', () => {
    const auto = { openButtons: 'auto', openDelaySec: 3 } as const;
    expect(nextDeadline(reading({ content: [text(100)] }, auto))).toEqual({ at: 1502 + 5000 + 3000 });
    const video = reading({ content: [media('video')] }, auto);
    expect(nextDeadline(video)).toBeNull();
    const ended = run(video, shown(20000));
    expect(nextDeadline(ended)).toEqual({ at: 23000 });
    expect(step(run(ended, tick(23000)))).toBe('open');
  });

  it('нет экрана или он закрылся — ждать не от кого', () => {
    expect(timer(run(reading({ content: [media('video')] }, {}, false), open(9000)))).toMatchObject({ startedAt: 9000 });
    const waiting = run(reading({ content: [media('video')] }), open(2000));
    expect(timer(run(waiting, screen(false, 4000)))).toMatchObject({ startedAt: 4000 });
  });

  it('настройка «сразу» ничего не ждёт и снимает ожидание посреди вопроса', () => {
    const waiting = run(reading({ content: [media('video')] }), open(2000));
    const now = { ...waiting.settings, questionTimer: 'now' as const };
    expect(timer(run(waiting, { type: 'updateSettings', at: 3000, settings: now }))).toMatchObject({ startedAt: 2000 });
  });

  it('кадры ведёт сервер по отсчёту: последнее видео не ждём, иначе отсчёт не начнётся', () => {
    const state = run(reading({ content: [media('image'), media('image'), media('video')] }), open(9000));
    expect(timer(state)).toMatchObject({ startedAt: 9000 });
  });

  it('без ведущего чтение стоит и продолжается с того же места', () => {
    const state = run(reading({ content: [text(100)] }), open(2000), host(false, 3502), host(true, 10000));
    expect(timer(state)).toMatchObject({ startedAt: 10000 + 3000 });
    const video = run(reading({ content: [media('video')] }), open(2000), host(false, 3000), shown(4000), host(true, 10000));
    expect(timer(video)).toMatchObject({ startedAt: 10000 });
  });

  it('отмена после конца показа второй раз его не ждёт', () => {
    const undone = run(reading({ content: [media('video')] }), open(2000), shown(4000), { type: 'undo', at: 5000 }, open(6000));
    expect(timer(undone)).toMatchObject({ startedAt: 6000 });
  });

  it('вопрос одного игрока, ответы всех и финал тоже ждут', () => {
    const solo = reading({ type: 'noRisk', content: [media('audio')] });
    expect([step(solo), timer(solo)]).toEqual(['answering', null]);
    expect(timer(run(solo, shown(8000)))).toMatchObject({ startedAt: 8000, durationMs: 30000 });

    const group = run(reading({ type: 'forAll', content: [media('audio')] }), open(2000));
    expect(nextDeadline(group)).toBeNull();
    expect(step(run(group, tick(999999)))).toBe('groupAnswer');
    expect(nextDeadline(run(group, shown(8000)))).toEqual({ at: 68000 });

    const final = run(reading({ content: [media('video')] }), { type: 'adjustScore', at: 3000, playerId: 'p1', score: 500 },
      { type: 'skipRound', at: 3000 }, { type: 'groupStake', at: 4000, playerId: 'p1', amount: 1 });
    expect([step(final), timer(final)]).toEqual(['answer', null]);
    expect(nextDeadline(run(final, shown(9000)))).toEqual({ at: 69000 });
  });
});
