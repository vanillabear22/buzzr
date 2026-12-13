import type { BoardView, PlayerPublic } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { formatScore } from '@/lib/format';
import { PlayerDot } from '@/ui/player-dot';

interface HostBoardProps {
  board: BoardView;
  chooser: PlayerPublic | undefined;
  disabled: boolean;
  onPick: (themeIndex: number, questionIndex: number) => void;
}

/** Табло пульта (Host-Game-Board, HostBoard): кто называет вопрос, сетка тем и цен, сыгранные ячейки пустые. */
export function HostBoard({ board, chooser, disabled, onPick }: HostBoardProps) {
  const columns = Math.max(1, ...board.themes.map((theme) => theme.cells.length));
  return (
    <>
      <p role="status" className="flex items-center gap-3 text-[15px]">
        {chooser ? (
          <>
            <PlayerDot decorative color={chooser.color} className="size-2.5" />
            <span>
              <b className="font-semibold">{chooser.name}</b> {m.host_board_names_question()}
            </span>
          </>
        ) : (
          m.host_board_pick()
        )}
      </p>
      <div
        style={{ gridTemplateColumns: `200px repeat(${columns}, minmax(0, 1fr))` }}
        className="grid min-h-[360px] flex-1 auto-rows-[minmax(0,1fr)] gap-2 rounded-xl bg-stage p-4"
      >
        {board.themes.map((theme, themeIndex) => (
          <div key={themeIndex} role="group" aria-label={theme.name} className="contents">
            <span className="flex items-center rounded-lg bg-bar px-3.5 font-medium wrap-anywhere">
              <span className="line-clamp-2" title={theme.name}>{theme.name}</span>
            </span>
            {theme.cells.map((cell) =>
              cell.played ? (
                <span
                  key={cell.questionIndex}
                  role="img"
                  aria-label={m.host_board_cell_played({ theme: theme.name, price: cell.price })}
                  className="rounded-lg bg-bar"
                />
              ) : (
                <button
                  key={cell.questionIndex}
                  type="button"
                  disabled={disabled}
                  aria-label={m.host_board_cell({ theme: theme.name, price: cell.price })}
                  onClick={() => onPick(themeIndex, cell.questionIndex)}
                  className="rounded-lg bg-muted font-title text-lg font-bold text-paper outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60 disabled:hover:bg-muted"
                >
                  {formatScore(cell.price)}
                </button>
              ),
            )}
            {Array.from({ length: columns - theme.cells.length }, (_, index) => <span key={`gap-${index}`} />)}
          </div>
        ))}
      </div>
    </>
  );
}
