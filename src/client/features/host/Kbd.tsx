import { cn } from '@/lib/utils';

/** Подсказка клавиши. Цвет берётся от кнопки (`currentColor`), поэтому читается и на светлой, и на тёмной. */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 items-center rounded border border-current/30 px-1.5 font-mono text-[11px] font-normal leading-none opacity-80',
        className,
      )}
    >
      {children}
    </kbd>
  );
}
