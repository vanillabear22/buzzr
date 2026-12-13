import { m } from '@/i18n';
import { LayoutGrid } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { BoardView, PlayerPublic } from '../../../shared/game/index.ts';
import { PlayerAvatar } from '@/ui/player-avatar';

/** Табло (Screen-Board): «Раунд N · название», кто выбирает, сетка тем и цен; сыгранные ячейки пустые. */
export function Board({
  board,
  round,
  chooser,
  cellId,
}: {
  board: BoardView;
  /** «Раунд 1 · Разминка». */
  round: string;
  chooser: PlayerPublic | null;
  /** Идентификатор для shared layout: тот же, что у экрана вопроса. */
  cellId: (themeIndex: number, questionIndex: number) => string;
}) {
  const reduced = useReducedMotion();
  const columns = Math.max(1, ...board.themes.map((theme) => theme.cells.length));
  return (
    <section aria-label={m.game_board_aria({ round })} className="flex h-full w-full flex-col gap-4 lg:gap-8">
      <header className="flex h-[30px] shrink-0 items-center gap-3 lg:h-12 lg:gap-[18px]">
        <h1 className="min-w-0 truncate font-title text-base font-medium text-haze lg:text-[26px]">{round}</h1>
        <span className="flex-1" />
        {chooser && (
          <p role="img" aria-label={m.game_chooser_aria({ name: chooser.name })} className="flex min-w-0 items-center gap-2.5 lg:gap-3.5">
            <LayoutGrid aria-hidden="true" className="size-5 shrink-0 text-haze lg:size-[30px]" />
            <PlayerAvatar name={chooser.name} color={chooser.color} className="size-8 text-sm lg:size-11 lg:text-[19px]" />
            <span className="truncate text-xl font-semibold lg:text-[30px]">{chooser.name}</span>
          </p>
        )}
      </header>
      <div
        style={{ gridTemplateColumns: `minmax(9rem, 1.6fr) repeat(${columns}, minmax(0, 1fr))` }}
        className="grid min-h-0 flex-1 auto-rows-[minmax(0,1fr)] gap-2 lg:gap-3.5"
      >
        {board.themes.map((theme, themeIndex) => (
          <div key={themeIndex} className="contents">
            <h2 className="flex min-h-0 items-center rounded-2xl bg-stage px-4 text-lg font-semibold [container-type:size] lg:rounded-3xl lg:px-8">
              <span className="line-clamp-2 text-[clamp(0.875rem,30cqh,2.125rem)] leading-tight wrap-anywhere" title={theme.name}>
                {theme.name}
              </span>
            </h2>
            {theme.cells.map((cell) => (
              <motion.div
                key={cell.questionIndex}
                layoutId={reduced ? undefined : cellId(themeIndex, cell.questionIndex)}
                transition={{ duration: 0.3 }}
                role="img"
                aria-label={cell.played ? m.game_cell_played({ theme: theme.name, price: cell.price }) : m.game_cell({ theme: theme.name, price: cell.price })}
                className={
                  cell.played
                    ? 'rounded-2xl bg-bar lg:rounded-3xl'
                    : 'flex items-center justify-center rounded-2xl bg-stage px-1 font-title text-[clamp(1rem,3vw,3.5rem)] font-bold tabular-nums lg:rounded-3xl'
                }
              >
                {!cell.played && cell.price}
              </motion.div>
            ))}
            {Array.from({ length: columns - theme.cells.length }, (_, index) => <span key={`gap-${index}`} />)}
          </div>
        ))}
      </div>
    </section>
  );
}
