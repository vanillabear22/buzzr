import { cn } from '@/lib/utils';

/** Логотип Buzzr — слово Unbounded; размер задаёт `className`. Единственное место, где определено его начертание. */
export function Logo({ className }: { className?: string }) {
  return <span className={cn('font-title text-xl font-bold', className)}>Buzzr</span>;
}
