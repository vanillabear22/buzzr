import type { BoardView, PlayerPublic } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { formatScore } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/ui/card';
import { PlayerName } from '@/ui/player-dot';

interface HostBoardProps {
  board: BoardView;
  chooser: PlayerPublic | undefined;
  disabled: boolean;
  onPick: (themeIndex: number, questionIndex: number) => void;
}

/** Компактное табло для выбора за игрока: темы строками, цены в ряд, сыгранные погашены. */
export function HostBoard({ board, chooser, disabled, onPick }: HostBoardProps) {
  const columns = Math.max(1, ...board.themes.map((theme) => theme.cells.length));
  const total = board.themes.reduce((sum, theme) => sum + theme.cells.length, 0);
  const played = board.themes.reduce((sum, theme) => sum + theme.cells.filter((cell) => cell.played).length, 0);

  return (
    <Card className="gap-3 py-4">
      <CardContent className="flex flex-col gap-3 px-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p role="status" className="flex items-center gap-2 text-base font-semibold">
            {m.host_board_chooses()} <PlayerName withDot player={chooser} className="text-muted-foreground" />
          </p>
          <p className="text-xs text-muted-foreground">
            {m.host_board_progress({ played, total })}
          </p>
        </div>
        <div className="flex flex-col divide-y divide-border">
          {board.themes.map((theme, themeIndex) => (
            <div
              key={themeIndex}
              role="group"
              aria-label={theme.name}
              style={{ '--cols': `minmax(12rem,1fr) repeat(${columns},minmax(0,1fr))` } as React.CSSProperties}
              className="grid grid-cols-[repeat(auto-fit,minmax(4.5rem,1fr))] items-center gap-1.5 py-2 sm:[grid-template-columns:var(--cols)] sm:gap-3"
            >
              <p className="col-span-full text-sm font-medium wrap-anywhere sm:col-span-1">{theme.name}</p>
                {theme.cells.map((cell) => (
                  <button
                    key={cell.questionIndex}
                    type="button"
                    disabled={cell.played || disabled}
                    aria-label={cell.played ? m.host_board_cell_played({ theme: theme.name, price: cell.price }) : m.host_board_cell({ theme: theme.name, price: cell.price })}
                    onClick={() => onPick(themeIndex, cell.questionIndex)}
                    className={cn(
                      'h-9 w-full rounded-md border px-3 font-mono text-sm tabular-nums outline-none transition-colors',
                      'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
                      cell.played
                        ? 'border-transparent text-muted-foreground/50 line-through'
                        : 'border-border bg-accent text-foreground hover:bg-foreground hover:text-background disabled:opacity-60 disabled:hover:bg-accent disabled:hover:text-foreground',
                    )}
                  >
                    {formatScore(cell.price)}
                  </button>
                ))}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
