import { m } from '../../i18n/index.ts';
import type { FinalStepKind, HostPhaseView, StepKind } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';

/** Подсказки для kbd: единый источник, чтобы кнопки и обработчик не расходились. */
export const HOTKEY_LABELS = {
  openButtons: () => m.host_hotkey_space(),
  nextFrame: () => m.host_hotkey_space(),
  reveal: () => m.host_hotkey_space(),
  next: () => m.host_hotkey_space(),
  playAgain: () => 'Enter',
  correct: () => 'Y',
  wrong: () => 'N',
  undo: () => 'Ctrl+Z',
} as const satisfies Record<string, () => string>;

/** Значения `aria-keyshortcuts` для тех же клавиш. */
export const HOTKEY_ARIA = {
  openButtons: 'Space',
  nextFrame: 'Space',
  reveal: 'Space',
  next: 'Space',
  playAgain: 'Enter',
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
  /** Вопрос из кадров: `next` — есть следующий, `fresh` — последний только что появился. */
  frame?: 'next' | 'fresh' | undefined;
  /** Нет связи с сервером: действия не уходят, клавиши молчат. */
  online: boolean;
  /** Письменные ответы (финал, проверка группового вопроса); без них клавиши проверки молчат. */
  final?: FinalHotkeyState;
}

/** Что нужно клавишам письменных ответов: шаг, кого проверять следующим и можно ли раскрывать дальше. */
export interface FinalHotkeyState {
  step: FinalStepKind;
  judgeId: string | null;
  canNext: boolean;
}

type FinalHostPhase = Pick<Extract<HostPhaseView, { kind: 'final' }>, 'step' | 'entries' | 'revealed' | 'participants'>;

export interface FinalNextState {
  /** Кнопка нужна на шагах проверки и раскрытия. */
  visible: boolean;
  enabled: boolean;
  label: string;
  /** Почему кнопка неактивна; `null`, если активна. */
  reason: string | null;
}

/** Первый игрок без вердикта: Y/N относятся к нему. */
export function firstUnjudged(entries: readonly { playerId: string; verdict: boolean | null }[]): string | null {
  return entries.find((entry) => entry.verdict === null)?.playerId ?? null;
}

/** Состояние кнопки «Раскрыть следующий ответ» и причина, если она неактивна. */
export function finalNextState(phase: FinalHostPhase): FinalNextState {
  const visible = phase.step.kind === 'judge' || phase.step.kind === 'reveal';
  const last = phase.revealed.length >= phase.participants.length;
  const label = last ? m.host_final_show_results() : m.host_final_reveal_next();
  const pending = phase.entries.filter((entry) => entry.verdict === null).length;
  if (pending > 0) {
    return { visible, enabled: false, label, reason: m.host_final_pending({ count: pending }) };
  }
  return { visible, enabled: true, label, reason: null };
}

export function finalHotkeyState(phase: FinalHostPhase): FinalHotkeyState {
  return { step: phase.step.kind, judgeId: firstUnjudged(phase.entries), canNext: finalNextState(phase).enabled };
}

/** То же для проверки и раскрытия группового вопроса; `undefined` — на остальных шагах. */
export function groupHotkeyState(phase: Pick<Extract<HostPhaseView, { kind: 'question' }>, 'step'> & { entries: Parameters<typeof firstUnjudged>[0] }): FinalHotkeyState | undefined {
  if (phase.step.kind === 'groupReveal') return { step: 'reveal', judgeId: null, canNext: true };
  if (phase.step.kind !== 'groupJudge') return undefined;
  const judgeId = firstUnjudged(phase.entries);
  return { step: 'judge', judgeId, canNext: judgeId === null };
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

/** Шаги, где пробел листает кадры. После вопроса (`awaitReveal`) он показывает ответ. */
export function hasFrameKey(step: StepKind | null): boolean {
  return step === 'reading' || step === 'open' || step === 'answering' || step === 'groupAnswer';
}

/** Клавиша и состояние игры → намерение ведущего или `null`. Чистая функция. */
export function intentForKey(press: KeyPress, context: HotkeyContext, target: HotkeyTarget): HostIntent | null {
  if (press.repeat || press.altKey || target === 'blocked' || !context.online) return null;

  if (press.ctrlKey || press.metaKey) {
    return press.code === 'KeyZ' && !press.shiftKey && context.canUndo ? { type: 'undo' } : null;
  }
  if (press.shiftKey) return null;

  const { phase, step } = context;
  const { final } = context;
  if (final?.step === 'judge' && final.judgeId) {
    if (press.code === 'KeyY') return { type: 'groupJudge', playerId: final.judgeId, correct: true };
    if (press.code === 'KeyN') return { type: 'groupJudge', playerId: final.judgeId, correct: false };
  }
  if (phase === 'question' && step === 'answering') {
    if (press.code === 'KeyY') return { type: 'judge', correct: true };
    if (press.code === 'KeyN') return { type: 'judge', correct: false };
  }

  // Пробел и Enter на фокусированной кнопке — её собственное действие
  if (target !== 'free') return null;

  // Пробел — главное действие шага: в чтении открыть кнопки, дальше — показать ответ
  if (press.code === 'Space') {
    if (phase === 'question' && context.frame === 'next' && hasFrameKey(step)) return { type: 'showFrames', all: false };
    if (phase === 'roundIntro') return { type: 'next' };
    if (phase === 'question' && step === 'reading') return { type: 'openButtons' };
    if (phase === 'question' && step === 'reveal') return { type: 'next' };
    if (final && (final.step === 'judge' || final.step === 'reveal') && final.canNext) return { type: 'next' };
    if (phase === 'question' && (step === 'open' || step === 'answering' || step === 'awaitReveal')) {
      // ведущий жал «следующий кадр», а последний в этот миг появился сам: ответ не выдаём
      return context.frame === 'fresh' ? null : { type: 'reveal' };
    }
    return null;
  }
  if (press.code === 'Enter' || press.code === 'NumpadEnter') {
    if (phase === 'roundIntro') return { type: 'next' };
    if (phase === 'question' && step === 'reading') return { type: 'openButtons' };
    if (phase === 'finished') return { type: 'playAgain' };
  }
  return null;
}
