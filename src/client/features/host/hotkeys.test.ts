import { describe, expect, it } from 'vitest';
import { classifyTarget, intentForKey, type HotkeyContext, type KeyPress } from './hotkeys.ts';

const press = (code: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  ...extra,
});

const question = (step: HotkeyContext['step'], canUndo = true): HotkeyContext => ({ phase: 'question', step, canUndo });

describe('intentForKey', () => {
  it('пробел показывает ответ на reading, open и answering', () => {
    for (const step of ['reading', 'open', 'answering'] as const) {
      expect(intentForKey(press('Space'), question(step), 'free')).toEqual({ type: 'reveal' });
    }
  });

  it('пробел на reveal идёт дальше, в заставке раунда тоже', () => {
    expect(intentForKey(press('Space'), question('reveal'), 'free')).toEqual({ type: 'next' });
    expect(intentForKey(press('Space'), { phase: 'roundIntro', step: null, canUndo: false }, 'free')).toEqual({ type: 'next' });
  });

  it('Enter открывает кнопки только на reading', () => {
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
    expect(intentForKey(press('KeyZ', { metaKey: true }), { phase: 'board', step: null, canUndo: true }, 'free')).toEqual({ type: 'undo' });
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

  it('на табло и в итогах клавиши молчат', () => {
    expect(intentForKey(press('Space'), { phase: 'board', step: null, canUndo: false }, 'free')).toBeNull();
    expect(intentForKey(press('Enter'), { phase: 'finished', step: null, canUndo: false }, 'free')).toBeNull();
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
