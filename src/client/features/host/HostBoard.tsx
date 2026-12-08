import type { BoardView, PlayerPublic } from '../../../shared/game/index.ts';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/ui/card';
import { formatScore } from './format.ts';
import { PlayerTag } from './PlayerTag.tsx';

interface HostBoardProps {
  board: BoardView;
  chooser: PlayerPublic | undefined;
  disabled: boolean;
  onPick: (themeIndex: number, questionIndex: number) => void;
}

/** Компактное табло для выбора за игрока: темы строками, цены в ряд, сыгранные погашены. */
export function HostBoard({ board, chooser, disabled, onPick }: HostBoardProps) {
  const total = board.themes.reduce((sum, theme) => sum + theme.cells.length, 0);
  const played = board.themes.reduce((sum, theme) => sum + theme.cells.filter((cell) => cell.played).length, 0);

  return (
    <Card className="gap-3 py-4">
      <CardContent className="flex flex-col gap-3 px-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p role="status" className="flex items-center gap-2 text-base font-semibold">
            Выбирает <PlayerTag player={chooser} />
          </p>
          <p className="text-xs text-muted-foreground">
            Сыграно {played} из {total}. Клик по цене выберет вопрос за игрока.
          </p>
        </div>
        <div className="flex flex-col divide-y divide-border">
          {board.themes.map((theme, themeIndex) => (
            <div
              key={themeIndex}
              role="group"
              aria-label={theme.name}
              className="grid grid-cols-1 items-center gap-1.5 py-2 sm:grid-cols-[minmax(8rem,14rem)_1fr] sm:gap-3"
            >
              <p className="text-sm font-medium">{theme.name}</p>
              <div className="flex flex-wrap gap-1.5">
                {theme.cells.map((cell) => (
                  <button
                    key={cell.questionIndex}
                    type="button"
                    disabled={cell.played || disabled}
                    aria-label={cell.played ? `${theme.name}, ${cell.price}: сыгран` : `${theme.name}, ${cell.price}`}
                    onClick={() => onPick(themeIndex, cell.questionIndex)}
                    className={cn(
                      'h-9 min-w-16 rounded-md border px-3 font-mono text-sm tabular-nums outline-none transition-colors',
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
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
