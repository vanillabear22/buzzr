import { useEffect } from 'react';
import type { HostView } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { useGameStore } from '@/lib/store';
import { classifyTarget, finalHotkeyState, groupHotkeyState, intentForKey } from './hotkeys.ts';

/** Подписывает горячие клавиши пульта; вся логика выбора действия в `intentForKey`. */
export function useHostHotkeys(view: HostView, run: (intent: HostIntent) => Promise<boolean>): void {
  const phase = view.phase.kind;
  const step = view.phase.kind === 'question' ? view.phase.step.kind : null;
  const { canUndo } = view;
  const written = view.phase.kind === 'final' ? finalHotkeyState(view.phase) : view.phase.kind === 'question' ? groupHotkeyState(view.phase) : undefined;
  const finalStep = written?.step ?? null;
  const judgeId = written?.judgeId ?? null;
  const canNext = written?.canNext ?? false;
  // hostReady: связь есть и сервер уже признал сокет ведущим (после resume), иначе действие получит forbidden
  const online = useGameStore((s) => s.connected && s.hostReady);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? classifyTarget(event.target) : 'free';
      const intent = intentForKey(event, { phase, step, canUndo, online, final: finalStep ? { step: finalStep, judgeId, canNext } : undefined }, target);
      if (!intent) return;
      event.preventDefault();
      void run(intent);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, step, canUndo, online, finalStep, judgeId, canNext, run]);
}
