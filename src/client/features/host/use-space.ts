import { useEffect, useRef } from 'react';
import { classifyTarget } from './hotkeys.ts';

/** Пробел вне полей ввода — главное действие панели (как на остальных шагах). */
export function useSpace(action: (() => void) | null) {
  const latest = useRef(action);
  useEffect(() => {
    latest.current = action;
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? classifyTarget(event.target) : 'free';
      if (target !== 'free' || !latest.current) return;
      event.preventDefault();
      latest.current();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
