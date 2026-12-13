import { Check, Clock, Users, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { AwaitRevealReason, PlayerPublic } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { formatDelta } from '@/lib/format';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';
import { awaitRevealText } from './await-reveal.ts';

/**
 * Итог вопроса вместо его текста, пока ведущий не открыл ответ (TV-Wait-*). Правильного ответа здесь нет.
 * Для «Верно» и «Неверно» — аватар отвечавшего, имя и изменение счёта.
 */
export function AwaitRevealStatus({
  reason,
  answerer,
  delta,
}: {
  reason: AwaitRevealReason | null;
  /** Игрок последнего ответа (при `correct` и `wrong`). */
  answerer: PlayerPublic | undefined;
  /** Изменение его счёта; 0 не показывается (вопрос без риска). */
  delta: number;
}) {
  const reduced = useReducedMotion();
  const verdict = (reason === 'correct' || reason === 'wrong') && answerer;
  return (
    <motion.div
      role="status"
      initial={reduced ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25 }}
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[22px] text-center"
    >
      {verdict ? (
        <div className="flex items-center gap-[22px]">
          <PlayerAvatar name={answerer.name} color={answerer.color} className="size-[clamp(5rem,14.4vh,10rem)] text-[clamp(2.25rem,6.1vh,4.25rem)]" />
          <span className="flex flex-col items-start gap-1">
            <span className="flex items-center gap-2.5 font-title text-[clamp(1.875rem,4.2vh,3rem)] font-bold">
              {reason === 'correct' ? <Check aria-hidden="true" strokeWidth={3} className="size-[1.1em]" /> : <X aria-hidden="true" strokeWidth={3} className="size-[1.1em]" />}
              {awaitRevealText(reason)}
            </span>
            <span className="font-title text-[clamp(3rem,8.9vh,6.5rem)] leading-none font-bold wrap-anywhere">
              {answerer.name}{' '}
              {delta !== 0 && <span className={cn('font-mono', reason === 'correct' && playerText(answerer.color))}>{formatDelta(delta)}</span>}
            </span>
          </span>
        </div>
      ) : (
        <>
          <span className="flex size-[clamp(5rem,14.4vh,10rem)] items-center justify-center rounded-full bg-muted text-haze">
            {reason === 'noBuzz' ? <Clock aria-hidden="true" strokeWidth={1.8} className="size-1/2" /> : <Users aria-hidden="true" strokeWidth={1.8} className="size-1/2" />}
          </span>
          <p className="font-title text-[clamp(2.5rem,7.8vh,5.5rem)] font-bold">{awaitRevealText(reason)}</p>
        </>
      )}
      <p className="text-[clamp(1.25rem,2.8vh,2rem)] text-haze">{m.game_wait_hint()}</p>
    </motion.div>
  );
}
