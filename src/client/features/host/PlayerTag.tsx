import type { PlayerPublic } from '../../../shared/game/index.ts';
import { playerBg, playerColorName, playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

/** Цветная точка игрока; название цвета в подписи, чтобы цвет не был единственным признаком. */
export function PlayerDot({ color, className }: { color: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label={`Цвет: ${playerColorName(color)}`}
      className={cn('inline-block size-3 shrink-0 rounded-full', playerBg(color), className)}
    />
  );
}

/** Точка и имя игрока цветом игрока. */
export function PlayerTag({ player, className }: { player: PlayerPublic | undefined; className?: string }) {
  if (!player) return <span className={cn('text-muted-foreground', className)}>игрок</span>;
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <PlayerDot color={player.color} />
      <span className={cn('truncate font-medium', playerText(player.color))}>{player.name}</span>
    </span>
  );
}
