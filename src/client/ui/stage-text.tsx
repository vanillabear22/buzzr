import { cn } from '@/lib/utils';

/** Текст карточки вопроса; кегль берёт у родителя. `compact` — пояснение под ответом. */
export function StageText({ children, replic = false, compact = false }: {
  children: string; replic?: boolean; compact?: boolean;
}) {
  return <p className={cn(
    'max-w-full shrink-0 leading-[1.28] font-medium text-balance',
    replic && 'font-normal text-haze italic',
    compact && 'note-50',
  )}>{children}</p>;
}
