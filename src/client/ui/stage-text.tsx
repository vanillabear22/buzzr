import { cn } from '@/lib/utils';

export function StageText({ children, replic = false, fit = false, compact = false }: {
  children: string; replic?: boolean; fit?: boolean; compact?: boolean;
}) {
  const size = compact ? 'text-[clamp(1.5rem,3.5vh,2.5rem)]'
    : fit ? 'text-[clamp(2rem,6.4vh,4.5rem)] leading-[1.28] font-medium' : 'text-4xl md:text-5xl';
  return <p className={cn(
    replic ? 'max-w-5xl shrink-0 text-haze italic wrap-anywhere' : 'max-w-6xl shrink-0 leading-snug font-semibold text-pretty wrap-anywhere',
    size,
  )}>{children}</p>;
}
