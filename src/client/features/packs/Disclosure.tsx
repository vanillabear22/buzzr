import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Заголовок раскрывающегося блока: шеврон вместо нативного треугольника. Родительский `<details>` должен иметь класс `group`. */
export function DisclosureSummary({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <summary
      className={cn(
        'flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden',
        className,
      )}
    >
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
      />
      {children}
    </summary>
  );
}
