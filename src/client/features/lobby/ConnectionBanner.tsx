import { m } from '@/i18n';
import { WifiOff } from 'lucide-react';
import { useGameStore } from '@/lib/store';

/** Индикатор «нет соединения» в потоке страницы (sticky, не перекрывает контент): виден, пока сокет отключён; после возврата связи пропадает сам. */
export function ConnectionBanner() {
  const connected = useGameStore((s) => s.connected);
  if (connected) return null;
  return (
    <div
      role="status"
      className="sticky inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-destructive px-4 py-2 text-sm font-medium text-ink"
    >
      <WifiOff className="size-4" aria-hidden="true" />
      {m.game_offline_banner()}
    </div>
  );
}
