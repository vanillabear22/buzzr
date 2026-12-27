import { m } from '@/i18n';
import { LayoutGrid } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { BoardView, PlayerPublic, TimerView } from '../../../shared/game/index.ts';
import { formatClock } from '@/lib/clock';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { FitBox } from '@/ui/fit-box';
import { PlayerAvatar } from '@/ui/player-avatar';

/** Табло (Screen-Board): «Раунд N · название», кто выбирает, сетка тем и цен; сыгранные ячейки пустые. */
export function Board({
  board,
  round,
  chooser,
  timer,
  cellId,
}: {
  board: BoardView;
  /** «Раунд 1 · Разминка». */
  round: string;
  chooser: PlayerPublic | null;
  /** Время хода выбирающего при автоведущем. */
  timer: TimerView | null;
  /** Идентификатор для shared layout: тот же, что у экрана вопроса. */
  cellId: (themeIndex: number, questionIndex: number) => string;
}) {
  const reduced = useReducedMotion();
  const countdown = useCountdown(timer);
  const columns = Math.max(1, ...board.themes.map((theme) => theme.cells.length));
  // Размер один на всё табло: самая длинная цена помещается в ячейку (цифра Unbounded — около 0,8em).
  const digits = Math.max(1, ...board.themes.flatMap((theme) => theme.cells.map((cell) => String(cell.price).length)));
  const priceSize = `min(45cqh, ${115 / digits}cqw)`;
  // 110 px макета; если вопросов так много, что они не влезают, — поровну всё, что осталось от темы (16%) и отступов gap-2.
  const minCell = `min(var(--u) * 110, 84% / ${columns} - var(--u) * 8)`;
  // Потолок кегля темы в долях высоты плитки: две строки входят; при 1–3 темах плитки высокие, поэтому доля меньше (около 90 px макета).
  const themeScale = Math.min(0.4, board.themes.length / 10);
  // Он же в CSS: высота плитки без gap-2 и py-1.
  const themeSize = `calc(((100cqh + var(--u) * 8) / ${board.themes.length} - var(--u) * 16) * ${themeScale})`;
  return (
    <section aria-label={m.game_board_aria({ round })} className="flex h-full w-full flex-col gap-8">
      <header className="flex shrink-0 items-center h-12 gap-[calc(var(--u)*18)]">
        <h1 className="min-w-0 truncate font-title font-medium text-haze text-[length:calc(var(--u)*26)]">{round}</h1>
        <span className="flex-1" />
        {chooser && (
          <p role="img" aria-label={m.common_choosing_name({ name: chooser.name })} className="flex min-w-0 items-center gap-3.5">
            <LayoutGrid aria-hidden="true" className="shrink-0 text-haze size-[calc(var(--u)*30)]" />
            <PlayerAvatar name={chooser.name} color={chooser.color} className="size-11 text-[length:calc(var(--u)*19)]" />
            <span className="truncate font-semibold text-[length:calc(var(--u)*30)]">{chooser.name}</span>
          </p>
        )}
        {countdown && (
          <span role="timer" aria-label={m.game_timer_aria()} className="font-mono font-semibold text-primary text-[length:calc(var(--u)*32)]">
            {formatClock(countdown.remainingMs)}
          </span>
        )}
      </header>
      {/* Колонка тем — по самой длинной теме, но не шире 34%; ещё уже, только когда ячейкам не хватает minCell. */}
      <div
        style={{ gridTemplateColumns: `fit-content(34%) repeat(${columns}, minmax(${minCell}, 1fr))` }}
        className="grid min-h-0 flex-1 auto-rows-[minmax(0,1fr)] gap-2 [container-type:size]"
      >
        {board.themes.map((theme, themeIndex) => (
          <div key={themeIndex} className="contents">
            <h2 className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] rounded-3xl bg-stage px-6 py-1 leading-tight font-semibold">
              {/* Ширину колонки задаёт эта невидимая строка, а не FitBox: его кегль сам зависит от ширины. pr — запас на округление. */}
              <span aria-hidden="true" style={{ fontSize: themeSize }} className="invisible h-0 overflow-hidden pr-[0.2em] whitespace-nowrap [grid-area:1/1]">{theme.name}</span>
              <FitBox oneLine maxHeight={themeScale} maxWidth={1} className="[contain:inline-size] [grid-area:1/1]">{theme.name}</FitBox>
            </h2>
            {theme.cells.map((cell) => (
              <motion.div
                key={cell.questionIndex}
                layoutId={reduced ? undefined : cellId(themeIndex, cell.questionIndex)}
                transition={{ duration: 0.3 }}
                role="img"
                aria-label={cell.played ? m.game_cell_played({ theme: theme.name, price: cell.price }) : m.common_cell({ theme: theme.name, price: cell.price })}
                className={
                  cell.played
                    ? 'bg-bar rounded-3xl'
                    : 'flex items-center justify-center bg-muted px-1 font-title font-bold tabular-nums [container-type:size] rounded-3xl'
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
