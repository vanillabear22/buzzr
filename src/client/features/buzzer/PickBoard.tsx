import { m } from '@/i18n';
import { useState } from 'react';
import type { BoardView } from '../../../shared/game/index.ts';
import { call } from '@/lib/socket';

/** Выбор вопроса, когда ход у игрока. Сыгранные ячейки недоступны, правила проверяет сервер. */
export function PickBoard({ board }: { board: BoardView }) {
  const [pending, setPending] = useState(false);

  const pick = (themeIndex: number, questionIndex: number) => {
    if (pending) return;
    setPending(true);
    // При успехе view сменит фазу и экран размонтируется; при ошибке возвращаем доступность.
    call('player:pick', { themeIndex, questionIndex }).catch(() => setPending(false));
  };

  return (
    <ul className="flex flex-col gap-3" aria-label={m.game_pick_aria()}>
      {board.themes.map((theme, themeIndex) => (
        <li key={themeIndex} className="flex flex-col gap-1.5">
          <h2 className="text-sm leading-tight font-semibold break-words">{theme.name}</h2>
          <div className="flex flex-wrap gap-2">
            {theme.cells.map((cell) => (
              <button
                key={cell.questionIndex}
                type="button"
                disabled={cell.played || pending}
                onClick={() => pick(themeIndex, cell.questionIndex)}
                aria-label={`${theme.name}, ${cell.price}`}
                className="min-h-12 min-w-16 flex-1 touch-manipulation rounded-xl bg-ink px-3 text-lg font-bold text-paper tabular-nums select-none focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:bg-ink/10 disabled:text-ink/40 disabled:line-through active:enabled:scale-[0.97] motion-reduce:active:enabled:scale-100"
              >
                {cell.price}
              </button>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
