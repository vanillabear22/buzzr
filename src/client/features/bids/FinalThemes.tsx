import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export interface FinalTheme {
  index: number;
  name: string;
  removed: boolean;
}

/**
 * Темы финала карточками как ячейки табло. Вычеркнутая гаснет до `haze`, поверх неё прорисовывается линия
 * (короткая анимация, при `prefers-reduced-motion` без неё).
 */
export function FinalThemes({ themes, size = 'screen' }: { themes: readonly FinalTheme[]; size?: 'screen' | 'compact' }) {
  const reduced = useReducedMotion();
  const big = size === 'screen';
  return (
    <ul
      aria-label="Темы финала"
      className={cn('grid w-full gap-3', big ? 'grid-cols-2 lg:grid-cols-3 lg:gap-4' : 'grid-cols-1')}
    >
      {themes.map((theme) => (
        <li
          key={theme.index}
          className={cn(
            'relative flex items-center justify-center rounded-2xl bg-stage px-4 py-3 text-balance wrap-anywhere transition-colors duration-300',
            big
              ? 'min-h-24 font-title text-[clamp(1rem,1.9vw,2.25rem)] leading-tight font-semibold lg:min-h-32'
              : 'min-h-12 text-base font-medium',
            theme.removed ? 'text-haze' : 'text-paper',
          )}
        >
          <span className="line-clamp-3">{theme.name}</span>
          {theme.removed && <span className="sr-only"> — вычеркнута</span>}
          <motion.span
            aria-hidden="true"
            className="absolute inset-x-4 top-1/2 h-0.5 origin-left rounded-full bg-haze lg:h-1"
            initial={false}
            animate={{ scaleX: theme.removed ? 1 : 0 }}
            transition={{ duration: reduced ? 0 : 0.3, ease: 'easeOut' }}
          />
        </li>
      ))}
    </ul>
  );
}
