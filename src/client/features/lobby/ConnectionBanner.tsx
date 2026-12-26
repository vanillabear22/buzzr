import { m } from '@/i18n';
import { useGameStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { Spinner } from '@/ui/process-status';

const LOOK = {
  host: { place: 'top-14 h-10 text-sm', text: () => m.host_offline_banner() },
  screen: { place: 'top-0 h-12 text-[17px]', text: () => m.game_offline_banner_screen() },
  phone: { place: 'top-0 h-[52px] text-[15px]', text: () => m.game_offline_banner() },
} as const;

/** Полоса «нет соединения» поверх страницы (Host-Game-NoConn, TV-NoConn, Phone-NoConn): последнее состояние остаётся под ней. */
export function ConnectionBanner({ role }: { role: keyof typeof LOOK }) {
  const connected = useGameStore((s) => s.connected);
  if (connected) return null;
  const look = LOOK[role];
  return (
    <div role="alert" className={cn('fixed inset-x-0 z-50 flex items-center justify-center gap-2.5 bg-destructive px-4 font-semibold text-ink', look.place)}>
      <Spinner className="size-[18px]" />
      {look.text()}
    </div>
  );
}
