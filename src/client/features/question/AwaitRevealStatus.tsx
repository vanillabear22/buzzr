import { motion, useReducedMotion } from 'motion/react';
import type { AwaitRevealReason, PlayerPublic } from '../../../shared/game/index.ts';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { awaitRevealText } from './await-reveal.ts';

/**
 * Крупный статус под вопросом, пока ведущий не открыл ответ. Правильного ответа здесь нет.
 * Для «Верно!» и «Неверно» окрашен цветом отвечавшего игрока.
 */
export function AwaitRevealStatus({
  reason,
  answerer,
  children,
}: {
  reason: AwaitRevealReason | null;
  /** Игрок последнего ответа: красит статус при `correct` и `wrong`. */
  answerer: PlayerPublic | undefined;
  /** Изменения счёта, собирает экран (features не импортируют друг друга). */
  children?: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const tinted = (reason === 'correct' || reason === 'wrong') && answerer;
  return (
    <motion.footer
      role="status"
      initial={reduced ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25 }}
      className="flex shrink-0 flex-col items-center gap-2 text-center lg:gap-4"
    >
      <p className={cn('font-title text-4xl leading-tight font-black text-balance wrap-anywhere lg:text-7xl', tinted ? playerText(answerer.color) : 'text-paper')}>
        {awaitRevealText(reason)}
      </p>
      {children}
    </motion.footer>
  );
}
