import { useEffect, useRef } from 'react';
import type { HostView } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { useGameStore } from '@/lib/store';
import { classifyTarget, finalHotkeyState, groupHotkeyState, intentForKey } from './hotkeys.ts';

/** Столько после смены кадра пробел не показывает ответ. */
const FRESH_FRAME_MS = 500;

/** Подписывает горячие клавиши пульта; вся логика выбора действия в `intentForKey`. */
export function useHostHotkeys(view: HostView, run: (intent: HostIntent) => Promise<boolean>): void {
  const phase = view.phase.kind;
  const step = view.phase.kind === 'question' ? view.phase.step.kind : null;
  const { canUndo } = view;
  const frames = view.phase.kind === 'question' ? view.phase.frames : null;
  const frameEnd = frames?.end ?? null;
  const hasNextFrame = view.phase.kind === 'question' && frames !== null && frames.end < view.phase.content.length;
  const frameShownAt = useRef(0);
  const written = view.phase.kind === 'final' ? finalHotkeyState(view.phase) : view.phase.kind === 'question' ? groupHotkeyState(view.phase) : undefined;
  const finalStep = written?.step ?? null;
  const judgeId = written?.judgeId ?? null;
  const canNext = written?.canNext ?? false;
  // hostReady: связь есть и сервер уже признал сокет ведущим (после resume), иначе действие получит forbidden
  const online = useGameStore((s) => s.connected && s.hostReady);

  useEffect(() => {
    frameShownAt.current = performance.now();
  }, [frameEnd]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? classifyTarget(event.target) : 'free';
      const fresh = frameEnd !== null && performance.now() - frameShownAt.current < FRESH_FRAME_MS;
      const frame = hasNextFrame ? 'next' : fresh ? 'fresh' : undefined;
      const intent = intentForKey(event, { phase, step, canUndo, frame, online, final: finalStep ? { step: finalStep, judgeId, canNext } : undefined }, target);
      if (!intent) return;
      event.preventDefault();
      void run(intent);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, step, canUndo, frameEnd, hasNextFrame, online, finalStep, judgeId, canNext, run]);
}
