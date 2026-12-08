import { m } from '@/i18n';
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
    <section aria-label={m.game_board_aria({ round })} className="mx-auto flex h-full w-full max-w-[120rem] flex-col gap-4 p-4 lg:gap-6 lg:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-haze lg:text-3xl">{round}</h1>
        {chooser && (
          <p className="flex min-w-0 items-center gap-3 text-lg font-semibold lg:text-3xl">
            <span className="text-haze">{m.game_chooses()}</span>
            <span className={cn('truncate rounded-lg px-3 py-1 text-ink', playerBg(chooser.color))}>{chooser.name}</span>
          </p>
        )}
      </header>
      <div className="grid min-h-0 flex-1 auto-rows-[minmax(0,1fr)] gap-2 lg:gap-3">
        {board.themes.map((theme, themeIndex) => (
          <div
            key={themeIndex}
            className="[container-type:size] grid min-h-0 gap-2 lg:gap-3"
            style={{ gridTemplateColumns: `minmax(9rem, 1.6fr) repeat(${columns}, minmax(4rem, 1fr))` }}
          >
            <h2 className="self-center px-2 font-title text-[clamp(0.75rem,22cqh,2rem)] leading-tight font-semibold wrap-anywhere lg:px-4">
              <span className="line-clamp-2" title={theme.name}>{theme.name}</span>
            </h2>
            {theme.cells.map((cell) => (
              <motion.div
                key={cell.questionIndex}
                layoutId={reduced ? undefined : cellId(themeIndex, cell.questionIndex)}
                transition={{ duration: 0.3 }}
                aria-label={cell.played ? m.game_cell_played({ theme: theme.name, price: cell.price }) : m.game_cell({ theme: theme.name, price: cell.price })}
                className={cn(
                  'flex items-center justify-center rounded-xl px-1 text-center font-title text-[clamp(0.875rem,42cqh,4.5rem)] font-bold wrap-anywhere tabular-nums lg:rounded-2xl',
                  cell.played ? 'bg-stage/35 text-haze' : 'bg-stage text-paper ring-1 ring-border ring-inset',
                )}
              >
                {cell.played ? <span aria-hidden="true">·</span> : cell.price}
              </motion.div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
