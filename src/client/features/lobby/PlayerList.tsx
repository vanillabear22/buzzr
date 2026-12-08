import type { PlayerPublic } from '../../../shared/game/index.ts';
import { playerBg, playerColorName } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

/** Цветная точка игрока. Название цвета — в подписи, чтобы цвет не был единственным признаком. */
export function ColorDot({ color, className }: { color: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label={`Цвет: ${playerColorName(color)}`}
      className={cn('inline-block size-3 shrink-0 rounded-full', playerBg(color), className)}
    />
  );
}

interface PlayerListProps {
  players: readonly PlayerPublic[];
  /** Действие в конце строки, например кнопка удаления. */
  renderAction?: (player: PlayerPublic) => React.ReactNode;
}

/** Плотный список игроков для пульта. */
export function PlayerList({ players, renderAction }: PlayerListProps) {
  if (players.length === 0) {
    return <p className="text-sm text-muted-foreground">Пока никого. Игроки появятся здесь, когда зайдут по коду или QR.</p>;
  }
  return (
    <ul className="divide-y divide-border">
      {players.map((player) => (
        <li key={player.id} className="flex items-center gap-3 py-2">
          <ColorDot color={player.color} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{player.name}</span>
          <span
            title={player.connected ? 'На связи' : 'Нет связи'}
            className={cn(
              'inline-block size-2.5 shrink-0 rounded-full',
              player.connected ? 'bg-emerald-400' : 'border-2 border-destructive',
            )}
          >
            <span className="sr-only">{player.connected ? 'на связи' : 'нет связи'}</span>
          </span>
          {renderAction?.(player)}
        </li>
      ))}
    </ul>
  );
}
