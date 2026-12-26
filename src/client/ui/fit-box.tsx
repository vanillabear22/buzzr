import { useLayoutEffect, useRef } from 'react';
import { largestFit } from '@/lib/largest-fit';
import { cn } from '@/lib/utils';

/**
 * Подбирает самый крупный кегль, при котором содержимое целиком помещается в блок. Размер блока задаёт родитель
 * (`flex-1`, ячейка сетки), размеры внутри — в `em`. `maxHeight`/`maxWidth` — потолок кегля в долях сторон блока.
 * Не хватает места: сначала отступает медиа (`data-tight`), потом кегль падает ниже 32 px, в конце рвутся длинные слова.
 * `oneLine` — сначала пробует уместить текст в одну строку, уменьшая кегль до 32 px; не вышло — переносит как обычно.
 */
export function FitBox({ maxHeight, maxWidth, oneLine = false, className, children }: {
  maxHeight: number;
  maxWidth: number;
  oneLine?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const target = box;

    function fit() {
      const { clientHeight, clientWidth } = target;
      if (clientHeight === 0 || clientWidth === 0) return;
      const max = Math.floor(Math.min(clientHeight * maxHeight, clientWidth * maxWidth));
      // те же 1920×1080, что и `--u`
      const unit = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
      const size = (px: number) => Math.max(1, Math.min(max, Math.round(px * unit)));
      const attempt = (min: number, tight: boolean, breakWords: boolean, nowrap = false) => {
        target.style.whiteSpace = nowrap ? 'nowrap' : '';
        target.toggleAttribute('data-tight', tight);
        target.style.overflowWrap = breakWords ? 'anywhere' : 'normal';
        return largestFit(min, max, (px) => {
          target.style.fontSize = `${px}px`;
          return target.scrollHeight <= target.clientHeight + 1 && target.scrollWidth <= target.clientWidth + 1;
        });
      };
      const best = (oneLine ? attempt(size(32), false, false, true) : null)
        ?? attempt(size(32), false, false) ?? attempt(size(32), true, false)
        ?? attempt(size(12), true, false) ?? attempt(1, true, true) ?? 1;
      target.style.fontSize = `${best}px`;
    }

    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(target);
    const content = new MutationObserver(fit);
    content.observe(target, { childList: true, characterData: true, subtree: true });
    // шрифт подгружается по диапазонам символов: до загрузки мерили запасной
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      resize.disconnect();
      content.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [maxHeight, maxWidth, oneLine, className]);

  // без переходов: иначе при `prefers-reduced-motion` (index.css) замер видит прежний кегль
  return <div ref={ref} className={cn('transition-none! **:transition-none! flex min-h-0 min-w-0 flex-col justify-center-safe overflow-hidden', className)}>{children}</div>;
}
