import { m } from '@/i18n';
import { motion, useReducedMotion } from 'motion/react';
import type { BuzzView, PlayerPublic } from '../../../shared/game/index.ts';
import { formatLag } from '@/lib/format';
import { playerBg } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { PlayerDot } from '@/ui/player-dot';

/** Опоздавшие столбиком: «Аня +0,12 с». Первый нажавший не показывается. */
export function LateList({ buzzes, players, className }: { buzzes: readonly BuzzView[]; players: readonly PlayerPublic[]; className?: string }) {
  const late = buzzes.slice(1);
  if (late.length === 0) return null;
  return (
    <ul aria-label={m.game_late_aria()} className={cn('grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-x-8 gap-y-2', className)}>
      {late.map((buzz) => {
        const player = players.find((p) => p.id === buzz.playerId);
        return (
          <li key={buzz.playerId} className="flex min-w-0 items-center gap-2 text-xl font-semibold lg:gap-4 lg:text-4xl">
            {player ? (
              <PlayerDot decorative color={player.color} className="size-4 border border-current lg:size-6" />
            ) : (
              <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-current bg-haze lg:size-6" />
            )}
            <span className="min-w-0 truncate">{player?.name ?? m.game_player_fallback()}</span>
            <span className="shrink-0 font-mono text-base tabular-nums lg:text-3xl">{formatLag(buzz.lagMs)}</span>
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
      role="status"
      initial={reduced ? false : { clipPath: 'circle(0% at 50% 100%)' }}
      animate={{ clipPath: 'circle(150% at 50% 100%)' }}
      exit={reduced ? undefined : { opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.3, ease: 'easeOut' }}
      className={cn(
        'absolute inset-0 z-20 grid justify-items-center overflow-auto p-5 text-ink [--timer-alert:var(--color-ink)] lg:p-12',
        player ? playerBg(player.color) : 'bg-haze',
      )}
    >
      <div className="m-auto flex w-full max-w-6xl flex-col items-center gap-4 lg:gap-6">
        <p className="text-2xl font-semibold lg:text-4xl">{m.game_answering()}</p>
        <p className="max-w-full text-center text-[clamp(2.5rem,7vw,9rem)] leading-none font-black text-balance wrap-anywhere">{player?.name ?? m.game_player_fallback()}</p>
        {timer && <div className="w-full max-w-2xl">{timer}</div>}
        <LateList buzzes={buzzes} players={players} className="w-full" />
      </div>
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
    <footer className="flex max-h-[45%] shrink-0 flex-col gap-3 overflow-hidden">
      {leader ? (
        <div className="flex min-h-0 flex-col items-start gap-3">
          <p className={cn('rounded-2xl px-4 py-2 text-xl font-bold wrap-anywhere text-ink lg:px-6 lg:text-4xl', playerBg(leader.color))}>{m.game_pressed({ name: leader.name })}</p>
          <LateList buzzes={buzzes} players={players} className="w-full" />
        </div>
      ) : step === 'open' ? (
        <div className="flex flex-col gap-3">
          <p className="text-2xl font-bold lg:text-4xl">{m.game_buttons_open()}</p>
          {timer}
        </div>
      ) : (
        <p className="text-xl text-haze lg:text-3xl">{m.game_reading()}</p>
      )}
      {falseNames.length > 0 && <p className="text-sm text-haze lg:text-xl">{m.game_false_start_names({ names: falseNames.join(', ') })}</p>}
    </footer>
  );
}
