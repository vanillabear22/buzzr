import { describe, expect, it } from 'vitest';
import { classifyTarget, finalHotkeyState, finalNextState, firstUnjudged, groupHotkeyState, intentForKey, type HotkeyContext, type KeyPress } from './hotkeys.ts';

const press = (code: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  ...extra,
});

const question = (step: HotkeyContext['step'], canUndo = true): HotkeyContext => ({ phase: 'question', step, canUndo, online: true });

describe('проверка группового вопроса', () => {
  const ctx = (verdicts: (boolean | null)[]): HotkeyContext => ({
    ...question('groupJudge'),
    final: groupHotkeyState({ step: { kind: 'groupJudge', reason: null }, entries: verdicts.map((verdict, i) => ({ playerId: `p${i + 1}`, answer: '', verdict })) }),
  });

  it('Y и N — первому без вердикта, пробел раскрывает, только когда вердикты у всех', () => {
    expect(intentForKey(press('KeyY'), ctx([true, null, null]), 'free')).toEqual({ type: 'groupJudge', playerId: 'p2', correct: true });
    expect(intentForKey(press('Space'), ctx([true, null]), 'free')).toBeNull();
    expect(intentForKey(press('Space'), ctx([true, false]), 'free')).toEqual({ type: 'next' });
    expect(intentForKey(press('KeyN'), ctx([true, false]), 'free')).toBeNull();
  });

  it('ставка всех: пробел раскрывает следующего', () => {
    const final = groupHotkeyState({ step: { kind: 'groupReveal', reason: null }, entries: [{ playerId: 'p1', verdict: true }] });
    expect(intentForKey(press('Space'), { ...question('groupReveal'), final }, 'free')).toEqual({ type: 'next' });
    expect(intentForKey(press('KeyY'), { ...question('groupReveal'), final }, 'free')).toBeNull();
  });

  it('пока ставят и отвечают, пробел молчит', () => {
    for (const step of ['groupStake', 'groupAnswer'] as const) expect(intentForKey(press('Space'), question(step), 'free')).toBeNull();
  });
});

describe('intentForKey', () => {
  it('пробел — главное действие шага: на reading открывает кнопки, на open и answering показывает ответ', () => {
    expect(intentForKey(press('Space'), question('reading'), 'free')).toEqual({ type: 'openButtons' });
    for (const step of ['open', 'answering'] as const) {
      expect(intentForKey(press('Space'), question(step), 'free')).toEqual({ type: 'reveal' });
    }
  });

  it('пробел листает кадры, пока есть следующий; после вопроса показывает ответ', () => {
    const next = (step: HotkeyContext['step']): HotkeyContext => ({ ...question(step), frame: 'next' });
    for (const step of ['reading', 'open', 'answering', 'groupAnswer'] as const) {
      expect(intentForKey(press('Space'), next(step), 'free')).toEqual({ type: 'showFrames', all: false });
    }
    expect(intentForKey(press('Space'), next('awaitReveal'), 'free')).toEqual({ type: 'reveal' });
    expect(intentForKey(press('Enter'), next('reading'), 'free')).toEqual({ type: 'openButtons' });
  });

  it('последний кадр только что появился — пробел не выдаёт ответ, но кнопки открывает', () => {
    const fresh = (step: HotkeyContext['step']): HotkeyContext => ({ ...question(step), frame: 'fresh' });
    expect(intentForKey(press('Space'), fresh('open'), 'free')).toBeNull();
    expect(intentForKey(press('Space'), fresh('reading'), 'free')).toEqual({ type: 'openButtons' });
  });

  it('пробел на awaitReveal показывает ответ, а не идёт дальше; Y и N молчат', () => {
    expect(intentForKey(press('Space'), question('awaitReveal'), 'free')).toEqual({ type: 'reveal' });
    expect(intentForKey(press('Space'), question('awaitReveal'), 'control')).toBeNull();
    expect(intentForKey(press('KeyY'), question('awaitReveal'), 'free')).toBeNull();
    expect(intentForKey(press('Enter'), question('awaitReveal'), 'free')).toBeNull();
  });

  it('пробел на reveal идёт дальше, в заставке раунда тоже', () => {
    expect(intentForKey(press('Space'), question('reveal'), 'free')).toEqual({ type: 'next' });
    expect(intentForKey(press('Space'), { phase: 'roundIntro', step: null, canUndo: false, online: true }, 'free')).toEqual({ type: 'next' });
  });

  it('Enter тоже открывает кнопки, только на reading', () => {
    expect(intentForKey(press('Enter'), question('reading'), 'free')).toEqual({ type: 'openButtons' });
    expect(intentForKey(press('Enter'), question('open'), 'free')).toBeNull();
    expect(intentForKey(press('Enter'), question('reveal'), 'free')).toBeNull();
  });

  it('Y и N судят только во время ответа', () => {
    expect(intentForKey(press('KeyY'), question('answering'), 'free')).toEqual({ type: 'judge', correct: true });
    expect(intentForKey(press('KeyN'), question('answering'), 'free')).toEqual({ type: 'judge', correct: false });
    expect(intentForKey(press('KeyY'), question('open'), 'free')).toBeNull();
    expect(intentForKey(press('KeyN'), question('reveal'), 'free')).toBeNull();
  });

  it('Y и N работают, когда фокус на кнопке', () => {
    expect(intentForKey(press('KeyY'), question('answering'), 'control')).toEqual({ type: 'judge', correct: true });
  });

  it('пробел и Enter на кнопке оставляем самой кнопке', () => {
    expect(intentForKey(press('Space'), question('reading'), 'control')).toBeNull();
    expect(intentForKey(press('Enter'), question('reading'), 'control')).toBeNull();
  });

  it('Ctrl+Z и Cmd+Z отменяют, только если есть что отменять', () => {
    expect(intentForKey(press('KeyZ', { ctrlKey: true }), question('reading'), 'free')).toEqual({ type: 'undo' });
    expect(intentForKey(press('KeyZ', { metaKey: true }), { phase: 'board', step: null, canUndo: true, online: true }, 'free')).toEqual({ type: 'undo' });
    expect(intentForKey(press('KeyZ', { ctrlKey: true }), question('reading', false), 'free')).toBeNull();
    expect(intentForKey(press('KeyZ', { ctrlKey: true, shiftKey: true }), question('reading'), 'free')).toBeNull();
  });

  it('в поле ввода и диалоге ничего не срабатывает', () => {
    for (const code of ['Space', 'Enter', 'KeyY', 'KeyN']) {
      expect(intentForKey(press(code), question('answering'), 'blocked')).toBeNull();
    }
    expect(intentForKey(press('KeyZ', { ctrlKey: true }), question('answering'), 'blocked')).toBeNull();
  });

  it('автоповтор, Alt и другие модификаторы игнорируются', () => {
    expect(intentForKey(press('Space', { repeat: true }), question('reading'), 'free')).toBeNull();
    expect(intentForKey(press('Space', { altKey: true }), question('reading'), 'free')).toBeNull();
    expect(intentForKey(press('KeyY', { ctrlKey: true }), question('answering'), 'free')).toBeNull();
  });

  it('на табло клавиши молчат', () => {
    expect(intentForKey(press('Space'), { phase: 'board', step: null, canUndo: false, online: true }, 'free')).toBeNull();
    expect(intentForKey(press('Enter'), { phase: 'board', step: null, canUndo: false, online: true }, 'free')).toBeNull();
  });

  it('в итогах Enter — «Сыграть ещё», пробел молчит', () => {
    const finished: HotkeyContext = { phase: 'finished', step: null, canUndo: false, online: true };
    expect(intentForKey(press('Enter'), finished, 'free')).toEqual({ type: 'playAgain' });
    expect(intentForKey(press('Enter'), finished, 'control')).toBeNull();
    expect(intentForKey(press('Space'), finished, 'free')).toBeNull();
  });
});

describe('без связи', () => {
  it('ни одна клавиша не срабатывает', () => {
    const offline: HotkeyContext = { phase: 'question', step: 'answering', canUndo: true, online: false };
    for (const code of ['Space', 'Enter', 'KeyY', 'KeyN']) {
      expect(intentForKey(press(code), offline, 'free')).toBeNull();
    }
    expect(intentForKey(press('KeyZ', { ctrlKey: true }), offline, 'free')).toBeNull();
    expect(intentForKey(press('KeyY'), offline, 'control')).toBeNull();
  });
});

describe('classifyTarget', () => {
  const el = (tagName: string, extra: Partial<{ isContentEditable: boolean; closest: (s: string) => unknown }> = {}) => ({
    tagName,
    closest: () => null,
    ...extra,
  });

  it('поля ввода блокируют', () => {
    expect(classifyTarget(el('INPUT'))).toBe('blocked');
    expect(classifyTarget(el('textarea'))).toBe('blocked');
    expect(classifyTarget(el('DIV', { isContentEditable: true }))).toBe('blocked');
  });

  it('элемент внутри диалога блокирует', () => {
    expect(classifyTarget(el('BUTTON', { closest: (s) => (s.includes('alertdialog') ? {} : null) }))).toBe('blocked');
  });

  it('кнопки и ссылки — control, остальное — free', () => {
    expect(classifyTarget(el('BUTTON'))).toBe('control');
    expect(classifyTarget(el('A'))).toBe('control');
    expect(classifyTarget(el('BODY'))).toBe('free');
    expect(classifyTarget(null)).toBe('free');
  });
});

describe('финал', () => {
  const entries = (...verdicts: (boolean | null)[]) => verdicts.map((verdict, i) => ({ playerId: `p${i + 1}`, verdict }));
  const phase = (step: 'judge' | 'reveal', verdicts: (boolean | null)[], revealed = 0) => ({
    step: { kind: step }, entries: entries(...verdicts), revealed: Array.from({ length: revealed }, () => ({})), participants: verdicts.map((_, i) => `p${i + 1}`),
  }) as Parameters<typeof finalNextState>[0];
  const ctx = (final: HotkeyContext['final']): HotkeyContext => ({ phase: 'final', step: null, canUndo: false, online: true, final });

  it('Y и N судят первого непроверенного', () => {
    const final = finalHotkeyState(phase('judge', [true, null, null]));
    expect(final.judgeId).toBe('p2');
    expect(intentForKey(press('KeyY'), ctx(final), 'free')).toEqual({ type: 'groupJudge', playerId: 'p2', correct: true });
    expect(intentForKey(press('KeyN'), ctx(final), 'control')).toEqual({ type: 'groupJudge', playerId: 'p2', correct: false });
  });

  it('Y и N молчат вне шага проверки и когда все проверены', () => {
    expect(intentForKey(press('KeyY'), ctx({ step: 'answer', judgeId: 'p1', canNext: false }), 'free')).toBeNull();
    expect(intentForKey(press('KeyY'), ctx(finalHotkeyState(phase('judge', [true, false]))), 'free')).toBeNull();
  });

  it('пробел раскрывает следующий ответ, только когда все проверены', () => {
    expect(intentForKey(press('Space'), ctx(finalHotkeyState(phase('judge', [true, false]))), 'free')).toEqual({ type: 'next' });
    expect(intentForKey(press('Space'), ctx(finalHotkeyState(phase('judge', [true, null]))), 'free')).toBeNull();
    expect(intentForKey(press('Space'), ctx({ step: 'stake', judgeId: null, canNext: true }), 'free')).toBeNull();
  });

  it('кнопка раскрытия: причина, пока есть непроверенные', () => {
    expect(firstUnjudged(entries(true, true))).toBeNull();
    const blocked = finalNextState(phase('judge', [true, null, null]));
    expect(blocked.enabled).toBe(false);
    expect(blocked.reason).toBe('Сначала проверьте ответы: осталось 2 ответа.');
    expect(finalNextState(phase('judge', [null])).reason).toBe('Сначала проверьте ответы: осталось 1 ответ.');
    expect(finalNextState(phase('judge', [true, false])).reason).toBeNull();
  });

  it('на последнем ответе кнопка называется «Показать итоги»', () => {
    expect(finalNextState(phase('reveal', [true, false], 1)).label).toBe('Раскрыть следующий ответ');
    expect(finalNextState(phase('reveal', [true, false], 2)).label).toBe('Показать итоги');
  });
});
