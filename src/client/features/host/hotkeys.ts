import type { HostPhaseView, StepKind } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';

/** Подсказки для kbd: единый источник, чтобы кнопки и обработчик не расходились. */
export const HOTKEY_LABELS = {
  openButtons: 'Enter',
  reveal: 'Пробел',
  next: 'Пробел',
  correct: 'Y',
  wrong: 'N',
  undo: 'Ctrl+Z',
} as const;

/** Значения `aria-keyshortcuts` для тех же клавиш. */
export const HOTKEY_ARIA = {
  openButtons: 'Enter',
  reveal: 'Space',
  next: 'Space',
  correct: 'Y',
  wrong: 'N',
  undo: 'Control+Z Meta+Z',
} as const;

/** Минимум полей KeyboardEvent, нужных для решения. `code` не зависит от раскладки (Y/N/Z работают и на русской). */
export interface KeyPress {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
}

export interface HotkeyContext {
  phase: HostPhaseView['kind'];
  /** Шаг вопроса, `null` вне вопроса. */
  step: StepKind | null;
  canUndo: boolean;
}

/**
 * Где стоит фокус:
 * - `free` — на странице; пробел и Enter наши.
 * - `control` — на кнопке или ссылке: пробел и Enter ей же и принадлежат, мы не вмешиваемся.
 * - `blocked` — поле ввода или диалог: клавиши пульта не срабатывают.
 */
export type HotkeyTarget = 'free' | 'control' | 'blocked';

/** Минимум от Element, чтобы функцию можно было проверить без DOM. */
export interface TargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const CONTROL_TAGS = new Set(['BUTTON', 'A', 'SUMMARY']);
const OVERLAY_SELECTOR = '[role="dialog"],[role="alertdialog"],[role="listbox"],[role="menu"]';

export function classifyTarget(target: TargetLike | null): HotkeyTarget {
  if (!target) return 'free';
  const tag = target.tagName?.toUpperCase() ?? '';
  if (EDITABLE_TAGS.has(tag) || target.isContentEditable) return 'blocked';
  if (target.closest?.(OVERLAY_SELECTOR)) return 'blocked';
  if (CONTROL_TAGS.has(tag) || target.closest?.('[role="button"]')) return 'control';
  return 'free';
}

/** Клавиша и состояние игры → намерение ведущего или `null`. Чистая функция. */
export function intentForKey(press: KeyPress, context: HotkeyContext, target: HotkeyTarget): HostIntent | null {
  if (press.repeat || press.altKey || target === 'blocked') return null;

  if (press.ctrlKey || press.metaKey) {
    return press.code === 'KeyZ' && !press.shiftKey && context.canUndo ? { type: 'undo' } : null;
  }
  if (press.shiftKey) return null;

  const { phase, step } = context;
  if (phase === 'question' && step === 'answering') {
    if (press.code === 'KeyY') return { type: 'judge', correct: true };
    if (press.code === 'KeyN') return { type: 'judge', correct: false };
  }

  // Пробел и Enter на фокусированной кнопке — её собственное действие
  if (target !== 'free') return null;

  if (press.code === 'Space') {
    if (phase === 'roundIntro') return { type: 'next' };
    if (phase === 'question' && step === 'reveal') return { type: 'next' };
    if (phase === 'question' && (step === 'open' || step === 'reading' || step === 'answering')) return { type: 'reveal' };
    return null;
  }
  if (press.code === 'Enter' || press.code === 'NumpadEnter') {
    if (phase === 'roundIntro') return { type: 'next' };
    if (phase === 'question' && step === 'reading') return { type: 'openButtons' };
  }
  return null;
}
