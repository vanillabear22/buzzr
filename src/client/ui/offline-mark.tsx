import { WifiOff } from 'lucide-react';
import { m } from '@/i18n';
import { cn } from '@/lib/utils';

/** Игрок без связи: один и тот же значок на пульте, ТВ и телефоне. */
export function OfflineMark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label={m.common_player_offline()} title={m.common_player_offline()} className={cn('size-4 shrink-0', className)}>
      <WifiOff aria-hidden="true" className="size-full" />
    </span>
  );
}
