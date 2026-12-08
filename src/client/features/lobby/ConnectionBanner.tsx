import { WifiOff } from 'lucide-react';
import { useGameStore } from '@/lib/store';

/** Индикатор «нет соединения»: виден, пока сокет отключён; после возврата связи пропадает сам. */
export function ConnectionBanner() {
  const connected = useGameStore((s) => s.connected);
  if (connected) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-destructive px-4 py-2 text-sm font-medium text-ink"
    >
      <WifiOff className="size-4" aria-hidden="true" />
      Нет соединения. Пробуем подключиться снова.
    </div>
  );
}
