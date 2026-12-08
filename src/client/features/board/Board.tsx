import { motion, useReducedMotion } from 'motion/react';
import type { BoardView, PlayerPublic } from '../../../shared/game/index.ts';
import { playerBg } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

/** Табло: строка на тему, ячейки с ценами; сыгранные погашены. */
export function Board({
  board,
  round,
  chooser,
  cellId,
}: {
  board: BoardView;
  round: string;
  chooser: PlayerPublic | null;
  /** Идентификатор для shared layout: тот же, что у экрана вопроса. */
  cellId: (themeIndex: number, questionIndex: number) => string;
}) {
  const reduced = useReducedMotion();
  const columns = Math.max(1, ...board.themes.map((theme) => theme.cells.length));
  return (
    <section aria-label={`Табло: ${round}`} className="flex h-full w-full flex-col gap-3 p-6">
      <header className="flex items-center justify-between gap-6 px-2 pb-1">
        <h1 className="text-3xl font-semibold text-haze">{round}</h1>
        {chooser && (
          <p className="flex items-center gap-3 text-4xl font-bold">
            <span className="text-haze">Выбирает</span>
            <span className={cn('rounded-xl px-4 py-1 text-ink', playerBg(chooser.color))}>{chooser.name}</span>
          </p>
        )}
      </header>
      {board.themes.map((theme, themeIndex) => (
        <div
          key={themeIndex}
          className="grid min-h-0 flex-1 gap-3"
          style={{ gridTemplateColumns: `minmax(0, 22rem) repeat(${columns}, minmax(0, 1fr))` }}
        >
          <h2 className="flex items-center rounded-2xl bg-ink px-5 text-3xl leading-tight font-bold text-balance break-words">
            {theme.name}
          </h2>
          {theme.cells.map((cell) => (
            <motion.div
              key={cell.questionIndex}
              layoutId={reduced ? undefined : cellId(themeIndex, cell.questionIndex)}
              transition={{ duration: 0.3 }}
              aria-label={cell.played ? `${theme.name}, ${cell.price}, сыгран` : `${theme.name}, ${cell.price}`}
              className={cn(
                'flex items-center justify-center rounded-2xl text-6xl font-black tabular-nums',
                cell.played ? 'bg-ink text-haze/40' : 'bg-stage text-paper shadow-[inset_0_0_0_2px_var(--color-border)]',
              )}
            >
              {cell.played ? '' : cell.price}
            </motion.div>
          ))}
        </div>
      ))}
    </section>
  );
}
