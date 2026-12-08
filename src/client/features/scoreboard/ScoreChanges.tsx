import { m } from '@/i18n';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { formatChange, type ScoreChange } from './standings.ts';

/** Строка «Борис +300» цветом игрока над правильным ответом. */
export function ScoreChanges({ changes, className }: { changes: readonly ScoreChange[]; className?: string }) {
  if (changes.length === 0) return null;
  return (
    <ul aria-label={m.game_changes_aria()} className={cn('flex flex-wrap justify-center gap-x-8 gap-y-2', className)}>
      {changes.map((change) => {
        const { player } = change;
        return (
        <li key={player.id} className={cn('font-title text-3xl font-bold wrap-anywhere lg:text-5xl', playerText(player.color))}>
          {player.name} {formatChange(change)}
        </li>
        );
      })}
    </ul>
  );
}
