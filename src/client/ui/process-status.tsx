import { cn } from '@/lib/utils';

/** Крутящаяся дуга цвета текста; при reduced-motion стоит. */
export function Spinner({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="5" className={cn('size-4 shrink-0 motion-safe:animate-spin', className)}>
      <circle cx="24" cy="24" r="20" className="opacity-25" />
      <path d="M24 4a20 20 0 0 1 20 20" strokeLinecap="round" />
    </svg>
  );
}

interface ProcessStatusProps {
  /** `inline` — строка внутри карточки, `page` — крупно по центру пустого экрана. */
  size?: 'inline' | 'page';
  /** Процесс идёт после сбоя (повторяем, переподключаемся). */
  error?: boolean;
  /** Кнопка под ситуацию, например «Повторить». */
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/** Идущий процесс: подключение, загрузка, повтор после сбоя. Ошибку, после которой ничего не происходит, так не показываем. */
export function ProcessStatus({ size = 'inline', error = false, action, className, children }: ProcessStatusProps) {
  const page = size === 'page';
  return (
    <div
      role={error ? 'alert' : 'status'}
      className={cn(
        'flex items-center motion-safe:animate-in motion-safe:fade-in',
        page ? 'flex-col justify-center gap-[22px] text-center text-[17px] font-medium' : 'flex-wrap gap-2.5 text-sm',
        !page && !error && 'text-haze',
        className,
      )}
    >
      <Spinner className={cn(error ? 'text-destructive' : 'text-primary', page && 'size-[72px]')} />
      <p className={cn(page && 'max-w-md text-balance')}>{children}</p>
      {action}
    </div>
  );
}
