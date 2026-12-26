import { m } from '@/i18n';
import { LayoutGrid } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { BoardView, PlayerPublic } from '../../../shared/game/index.ts';
import { FitBox } from '@/ui/fit-box';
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
  // Размер один на всё табло: самая длинная цена помещается в ячейку (цифра Unbounded — около 0,8em).
  const digits = Math.max(1, ...board.themes.flatMap((theme) => theme.cells.map((cell) => String(cell.price).length)));
  const priceSize = `min(45cqh, ${115 / digits}cqw)`;
  return (
    <section aria-label={m.game_board_aria({ round })} className="flex h-full w-full flex-col gap-8">
      <header className="flex shrink-0 items-center h-12 gap-[calc(var(--u)*18)]">
        <h1 className="min-w-0 truncate font-title font-medium text-haze text-[length:calc(var(--u)*26)]">{round}</h1>
        <span className="flex-1" />
        {chooser && (
          <p role="img" aria-label={m.game_chooser_aria({ name: chooser.name })} className="flex min-w-0 items-center gap-3.5">
            <LayoutGrid aria-hidden="true" className="shrink-0 text-haze size-[calc(var(--u)*30)]" />
            <PlayerAvatar name={chooser.name} color={chooser.color} className="size-11 text-[length:calc(var(--u)*19)]" />
            <span className="truncate font-semibold text-[length:calc(var(--u)*30)]">{chooser.name}</span>
          </p>
        )}
      </header>
      <div
        style={{ gridTemplateColumns: `minmax(16%, 1.6fr) repeat(${columns}, minmax(0, 1fr))` }}
        className="grid min-h-0 flex-1 auto-rows-[minmax(0,1fr)] gap-3.5"
      >
        {board.themes.map((theme, themeIndex) => (
          <div key={themeIndex} className="contents">
            <h2 className="flex min-h-0 min-w-0 rounded-3xl bg-stage px-6 py-1 leading-tight font-semibold">
              <FitBox maxHeight={0.4} maxWidth={0.15} className="flex-1">{theme.name}</FitBox>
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
                    ? 'bg-bar rounded-3xl'
                    : 'flex items-center justify-center bg-stage px-1 font-title font-bold tabular-nums [container-type:size] rounded-3xl'
                }
              >
                {!cell.played && <span style={{ fontSize: priceSize }}>{cell.price}</span>}
              </motion.div>
            ))}
            {Array.from({ length: columns - theme.cells.length }, (_, index) => <span key={`gap-${index}`} />)}
          </div>
        ))}
      </div>
    </section>
  );
}
