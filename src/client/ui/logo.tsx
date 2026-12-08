import { Zap } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Логотип Buzzr (знак и название): единственное место, где определено его начертание. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-3', className)}>
      <span className="grid size-9 place-items-center rounded-xl bg-paper text-ink">
        <Zap aria-hidden="true" className="size-5 fill-current" />
      </span>
      <span className="font-title text-2xl font-bold tracking-tight">Buzzr</span>
    </span>
  );
}
