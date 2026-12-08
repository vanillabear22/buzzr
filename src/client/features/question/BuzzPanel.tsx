import { motion, useReducedMotion } from 'motion/react';
import type { BuzzView, PlayerPublic } from '../../../shared/game/index.ts';
import { playerBg } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { formatLag } from './lag.ts';

/** Опоздавшие столбиком: «Аня +0,12 с». Первый нажавший не показывается. */
export function LateList({ buzzes, players, className }: { buzzes: readonly BuzzView[]; players: readonly PlayerPublic[]; className?: string }) {
  const late = buzzes.slice(1);
  if (late.length === 0) return null;
  return (
    <ul aria-label="Опоздавшие" className={cn('flex flex-col gap-2', className)}>
      {late.map((buzz) => {
        const player = players.find((p) => p.id === buzz.playerId);
        return (
          <li key={buzz.playerId} className="flex items-center gap-4 text-4xl font-semibold">
            <span aria-hidden="true" className={cn('size-6 rounded-full', player ? playerBg(player.color) : 'bg-haze')} />
            <span className="truncate">{player?.name ?? 'Игрок'}</span>
            <span className="font-mono text-3xl text-current/80 tabular-nums">{formatLag(buzz.lagMs)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Заливка цветом отвечающего: волна от нижнего края, имя крупно, ниже опоздавшие и таймер.
 * Лежит поверх вопроса, медиа под ней продолжают играть.
 */
export function AnsweringOverlay({
  player,
  buzzes,
  players,
  timer,
}: {
  player: PlayerPublic | undefined;
  buzzes: readonly BuzzView[];
  players: readonly PlayerPublic[];
  /** Таймер собирает экран (features не импортируют друг друга). */
  timer: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      key={player?.id ?? 'unknown'}
      role="status"
      initial={reduced ? { opacity: 0 } : { clipPath: 'circle(0% at 50% 100%)' }}
      animate={reduced ? { opacity: 1 } : { clipPath: 'circle(150% at 50% 100%)' }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className={cn('absolute inset-0 z-20 flex flex-col items-center justify-center gap-10 p-12 text-ink', player ? playerBg(player.color) : 'bg-haze')}
    >
      <p className="text-4xl font-semibold">Отвечает</p>
      <p className="max-w-full truncate text-[10rem] leading-none font-black">{player?.name ?? 'Игрок'}</p>
      {timer && <div className="w-full max-w-4xl">{timer}</div>}
      <LateList buzzes={buzzes} players={players} />
    </motion.div>
  );
}

/** Статус шага: чтение, кнопки открыты (с таймером), окно одновременных нажатий. */
export function StepStatus({
  step,
  timer,
  buzzes,
  players,
  falseStarts,
}: {
  step: 'reading' | 'open';
  timer: React.ReactNode;
  buzzes: readonly BuzzView[];
  players: readonly PlayerPublic[];
  falseStarts: readonly string[];
}) {
  const first = buzzes[0];
  const leader = first && players.find((p) => p.id === first.playerId);
  const falseNames = falseStarts.map((id) => players.find((p) => p.id === id)?.name).filter((n): n is string => Boolean(n));
  return (
    <footer className="flex flex-col gap-4">
      {leader ? (
        <div className="flex flex-col items-start gap-3">
          <p className={cn('rounded-2xl px-6 py-2 text-5xl font-black text-ink', playerBg(leader.color))}>{leader.name} нажал(а)</p>
          <LateList buzzes={buzzes} players={players} />
        </div>
      ) : step === 'open' ? (
        <div className="flex flex-col gap-3">
          <p className="text-4xl font-bold">Кнопки открыты</p>
          {timer}
        </div>
      ) : (
        <p className="text-3xl text-haze">Читаем вопрос, кнопки пока закрыты</p>
      )}
      {falseNames.length > 0 && <p className="text-xl text-haze">Фальстарт: {falseNames.join(', ')}</p>}
    </footer>
  );
}
