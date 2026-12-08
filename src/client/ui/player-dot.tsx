import { m } from '@/i18n';
import type { PlayerPublic } from '../../shared/game/index.ts';
import { playerBg, playerColorName, playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

/**
 * Точка цвета игрока (по умолчанию `size-3`; размер и форма меняются через `className`).
 * Название цвета в подписи, чтобы цвет не был единственным признаком; `decorative` прячет её от скринридера,
 * когда рядом уже есть имя игрока.
 */
export function PlayerDot({ color, className, decorative = false }: { color: number; className?: string; decorative?: boolean }) {
  return (
    <span
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': m.common_player_color({ name: playerColorName(color) }) })}
      className={cn('inline-block size-3 shrink-0 rounded-full', playerBg(color), className)}
    />
  );
}

/**
 * Имя игрока цветом игрока. `withDot` добавляет перед именем точку и обрезает длинное имя (для пульта и списков);
 * без неё имя встаёт в строку текста. Игрока нет (удалён) — «игрок» цветом окружающего текста.
 */
export function PlayerName({ player, withDot = false, className }: {
  player: Pick<PlayerPublic, 'name' | 'color'> | undefined;
  withDot?: boolean;
  className?: string;
}) {
  if (!player) return <span className={className}>{m.common_player_fallback()}</span>;
  if (!withDot) return <span className={cn('font-semibold', playerText(player.color), className)}>{player.name}</span>;
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <PlayerDot color={player.color} />
      <span className={cn('truncate font-medium', playerText(player.color))}>{player.name}</span>
    </span>
  );
}
