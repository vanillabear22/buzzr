import { describe, expect, it } from 'vitest';
import { reduce } from './reduce.ts';
import { State, type Step } from './state.ts';
import { inQuestion, opened, run, started } from './testing.ts';
import { nextDeadline } from './timers.ts';
import { toHostView, toPlayerView, toScreenView } from './views.ts';

const pause = (s: State, at: number) => run(s, { type: 'setHostConnected', at, connected: false });
const resume = (s: State, at: number) => run(s, { type: 'setHostConnected', at, connected: true });
const step = (s: State): Step => {
  if (s.phase.kind !== 'question') throw new Error('not a question');
  return s.phase.step;
};

describe('пауза без ведущего', () => {
  it('окно кнопки стоит: сроков нет, нажатие отклоняется, при возврате отметки сдвигаются на паузу', () => {
    let s = run(opened(), { type: 'buzz', at: 1500, playerId: 'p1' });
    s = pause(s, 1600);
    expect(nextDeadline(s)).toBeNull();
    expect(reduce(s, { type: 'buzz', at: 1700, playerId: 'p2' })).toMatchObject({ ok: false, error: { code: 'host_disconnected' } });
    expect(reduce(s, { type: 'timeout', at: 9000, random: 0 })).toMatchObject({ ok: true, state: s });
    s = resume(s, 11600);
    expect(s.pausedAt).toBeNull();
    expect(step(s)).toMatchObject({ kind: 'open', openedAt: 11000, buzzes: [{ playerId: 'p1', at: 11500 }] });
    expect(nextDeadline(s)).not.toBeNull();
  });

  it('повторная пауза не переносит её начало; возврат без паузы ничего не меняет', () => {
    const s = pause(pause(opened(), 2000), 5000);
    expect(s.pausedAt).toBe(2000);
    const live = opened();
    expect(resume(live, 9000)).toEqual(live);
  });

  it('чтение и ответ', () => {
    let s = resume(pause(inQuestion(), 3000), 4000);
    expect(step(s)).toEqual({ kind: 'reading', startedAt: 2502 });
    // пауза во время показа темы и цены: досматриваем остаток
    const title = run(started(), { type: 'next', at: 1 }, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 });
    s = resume(pause(title, 100), 1100);
    expect(step(s)).toEqual({ kind: 'reading', startedAt: 1002, intro: true });
    expect(nextDeadline(s)).toEqual({ at: 2502 });
    s = run(opened(), { type: 'buzz', at: 1500, playerId: 'p1' }, { type: 'timeout', at: 1500 + 1000, random: 0 });
    expect(step(s)).toMatchObject({ kind: 'answering' });
    const answerStart = (step(s) as Extract<Step, { kind: 'answering' }>).startedAt;
    s = resume(pause(s, answerStart + 100), answerStart + 600);
    expect(step(s)).toMatchObject({ startedAt: answerStart + 500 });
  });

  it('время раунда на табло и ход аукциона', () => {
    let board = run(started(), { type: 'next', at: 1 });
    board = resume(pause(board, 10), 60);
    expect(board.game?.roundStartedAt).toBe(51);

    const base = opened();
    if (base.phase.kind !== 'question') throw new Error();
    const auction: State = { ...base, phase: { ...base.phase, step: { kind: 'stake', order: ['p1', 'p2'], turnId: 'p1', turnStartedAt: 100, bid: null, passed: [] } } };
    expect(step(resume(pause(auction, 300), 1300))).toMatchObject({ turnStartedAt: 1100 });
    expect(reduce(pause(auction, 300), { type: 'stake', at: 400, by: 'p1', bid: { kind: 'pass' } }))
      .toMatchObject({ ok: false, error: { code: 'host_disconnected' } });
  });

  it('финал: ставки на паузе принимаются, шаг, начатый на паузе, стартует в момент возврата', () => {
    let s = run(started(2), { type: 'adjustScore', at: 0, playerId: 'p1', score: 100 }, { type: 'adjustScore', at: 0, playerId: 'p2', score: 200 },
      { type: 'next', at: 1 }, { type: 'skipRound', at: 5, random: 0 });
    expect(s.phase).toMatchObject({ kind: 'final', step: { kind: 'stake', startedAt: 5 } });
    s = pause(s, 10);
    expect(reduce(s, { type: 'removeTheme', at: 15, by: 'p1', themeIndex: 0 })).toMatchObject({ ok: false, error: { code: 'host_disconnected' } });
    s = run(s, { type: 'groupStake', at: 20, playerId: 'p1', amount: 50 }, { type: 'groupStake', at: 30, playerId: 'p2', amount: 50 });
    expect(s.phase).toMatchObject({ kind: 'final', step: { kind: 'answer', startedAt: 30 } });
    // отсчёт стоит: ответ проходит и позже исходного срока
    expect(reduce(s, { type: 'groupAnswer', at: 9_000_000, playerId: 'p1', text: 'а' }).ok).toBe(true);
    s = resume(s, 100);
    expect(s.phase).toMatchObject({ step: { kind: 'answer', startedAt: 100 } });
  });

  it('представления: флаг ведущего и остановленные таймеры у всех ролей', () => {
    const live = opened();
    expect(toScreenView(live, 1000).hostConnected).toBe(true);
    const s = pause(live, 1500);
    const views = [toHostView(s, 2000), toScreenView(s, 2000), toPlayerView(s, 'p1', 2000)!];
    for (const view of views) {
      expect(view.hostConnected).toBe(false);
      expect(view.phase).toMatchObject({ timer: { startedAt: 1000, pausedAt: 1500 } });
    }
    expect(toScreenView(resume(s, 3000), 3000).phase).toMatchObject({ timer: { startedAt: 2500, pausedAt: null } });
  });

  it('старое состояние без отметки паузы читается схемой', () => {
    const legacy: Partial<State> = { ...opened() };
    delete legacy.pausedAt;
    expect(State.parse(legacy).pausedAt).toBeNull();
  });
});
