import { describe, expect, it } from 'vitest';
import { NO_FALSE_START, pressFalseStart, shownButton, stepFalseStart } from './false-start.ts';

describe('штраф фальстарта на телефоне', () => {
  const early = pressFalseStart(NO_FALSE_START, 'closed', true);

  it('нажатие во время чтения — штраф и после открытия кнопок, пока идёт отсчёт', () => {
    expect(shownButton('closed', early)).toBe('penalty');
    const opened = stepFalseStart(early, 'open', false);
    expect(opened).toEqual({ early: false, running: true });
    expect(shownButton('open', opened)).toBe('penalty');
    expect(shownButton('open', NO_FALSE_START)).toBe('open');
  });

  it('нажатие не во время чтения — штрафа нет', () => {
    expect(pressFalseStart(NO_FALSE_START, 'closed', false)).toBe(NO_FALSE_START);
    expect(stepFalseStart(NO_FALSE_START, 'open', false)).toBe(NO_FALSE_START);
  });

  it('на других шагах штраф сбрасывается, во время чтения сохраняется', () => {
    expect(stepFalseStart(early, 'closed', false)).toBe(NO_FALSE_START);
    expect(stepFalseStart(early, 'closed', true)).toBe(early);
  });
});
