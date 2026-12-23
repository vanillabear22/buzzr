import { Star } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';
import { m } from '@/i18n';
import { cn } from '@/lib/utils';

const STARS = [1, 2, 3, 4, 5] as const;

/**
 * Оценка от 1 до 5 звёзд: радиогруппа, стрелки меняют выбор. Цвет — `currentColor` (задаётся `className`),
 * размер звезды — `starClassName`.
 */
export function StarRating({ value, onChange, label, className, starClassName, disabled = false }: {
  value: number | null;
  onChange: (stars: number) => void;
  label: string;
  className?: string;
  starClassName?: string;
  disabled?: boolean;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function pick(stars: number) {
    onChange(stars);
    buttons.current[stars - 1]?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    const current = value ?? 0;
    const next = { ArrowRight: current + 1, ArrowUp: current + 1, ArrowLeft: current - 1, ArrowDown: current - 1, Home: 1, End: 5 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    pick(Math.min(5, Math.max(1, next)));
  }

  return (
    <div role="radiogroup" aria-label={label} className={cn('flex items-center gap-1', className)}>
      {STARS.map((stars) => (
        <button
          key={stars}
          ref={(node) => { buttons.current[stars - 1] = node; }}
          type="button"
          role="radio"
          aria-checked={value === stars}
          aria-label={m.rating_star({ count: stars })}
          // в группу попадают стрелками: в порядке Tab только выбранная звезда (или первая)
          tabIndex={stars === (value ?? 1) ? 0 : -1}
          disabled={disabled}
          onClick={() => pick(stars)}
          onKeyDown={onKeyDown}
          className="rounded-md p-0.5 outline-none transition-transform focus-visible:ring-2 focus-visible:ring-primary active:scale-90 disabled:opacity-50 motion-reduce:transition-none"
        >
          <Star aria-hidden className={cn('size-6', value !== null && stars <= value ? 'fill-current' : 'opacity-40', starClassName)} />
        </button>
      ))}
    </div>
  );
}
