import { useEffect } from 'react';
import type { HostView } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { classifyTarget, intentForKey } from './hotkeys.ts';

/** Подписывает горячие клавиши пульта; вся логика выбора действия в `intentForKey`. */
export function useHostHotkeys(view: HostView, run: (intent: HostIntent) => Promise<boolean>): void {
  const phase = view.phase.kind;
  const step = view.phase.kind === 'question' ? view.phase.step.kind : null;
  const { canUndo } = view;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? classifyTarget(event.target) : 'free';
      const intent = intentForKey(event, { phase, step, canUndo }, target);
      if (!intent) return;
      event.preventDefault();
      void run(intent);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, step, canUndo, run]);
}
