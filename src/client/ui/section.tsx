import { useId } from 'react';
import { cn } from '@/lib/utils';

type SectionProps = Omit<React.ComponentProps<'section'>, 'title'> & { title: React.ReactNode; aside?: React.ReactNode };

/** Карточка широкого экрана: мелкий заголовок, справа от него — действия (`aside`). */
export function Section({ title, aside, className, children, ...props }: SectionProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn('flex flex-col gap-2 rounded-xl bg-stage p-5', className)} {...props}>
      <div className="mb-1 flex min-h-[34px] items-center gap-2">
        <h2 id={id} className="min-w-0 truncate text-[13px] font-semibold text-haze">{title}</h2>
        <span className="flex-1" />
        {aside}
      </div>
      {children}
    </section>
  );
}
