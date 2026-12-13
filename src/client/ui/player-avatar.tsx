import { PLAYER_HEX } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

/**
 * Кружок с первой буквой имени в цвете игрока. Отключённый — только контур.
 * `inverted` — тёмный кружок с буквой цвета игрока (на плитке, залитой его цветом).
 * Декоративный: имя всегда стоит рядом.
 */
export function PlayerAvatar({ name, color, off = false, inverted = false, className }: {
  name: string;
  color: number;
  off?: boolean;
  inverted?: boolean;
  className?: string;
}) {
  const hex = PLAYER_HEX[((color % 8) + 8) % 8];
  const style = off
    ? { borderColor: hex, color: hex }
    : inverted
      ? { color: hex }
      : { backgroundColor: hex };
  return (
    <span
      aria-hidden="true"
      style={style}
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-full font-title text-[10px] font-bold',
        off ? 'border-2' : inverted ? 'bg-ink' : 'text-ink',
        className,
      )}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
