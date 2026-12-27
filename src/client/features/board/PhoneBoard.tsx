import type { BoardView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { formatScore } from '@/lib/format';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

/** Табло на телефоне того, чей ход, при автоведущем: темы одна под другой, цены — кнопки. Сыгранные темы не показываем. */
export function PhoneBoard({ board, color, busy, onPick }: {
  board: BoardView;
  color: number;
  busy: boolean;
  onPick: (themeIndex: number, questionIndex: number) => void;
}) {
  return (
    <div className="flex flex-col gap-3.5">
      {board.themes.map((theme, themeIndex) => theme.cells.some((cell) => !cell.played) && (
        <div key={themeIndex} role="group" aria-label={theme.name} className="flex flex-col gap-1.5">
          <p aria-hidden="true" className="text-base leading-tight font-semibold wrap-anywhere">{theme.name}</p>
          <div className="grid grid-cols-5 gap-1.5">
            {theme.cells.map((cell) => (cell.played ? <span key={cell.questionIndex} className="h-12 rounded-2xl bg-ink/8" /> : (
              <button key={cell.questionIndex} type="button" disabled={busy} aria-label={m.common_cell({ theme: theme.name, price: cell.price })}
                onClick={() => onPick(themeIndex, cell.questionIndex)}
                className={cn('h-12 min-w-0 rounded-2xl bg-ink font-title text-[15px] font-bold outline-none focus-visible:ring-4 focus-visible:ring-ink/40 disabled:opacity-60', playerText(color))}>
                {formatScore(cell.price)}
              </button>
            )))}
          </div>
        </div>
      ))}
    </div>
  );
}
