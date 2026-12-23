import { Cat, Gavel, MessageCircleOff, ShieldCheck, Tag, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { QuestionType } from '../../../shared/pack/schema.ts';

// Обычный вопрос не отмечаем; варианты кота — кот + уточнение.
const icons: Record<QuestionType, LucideIcon[]> = {
  simple: [], stake: [Gavel], noRisk: [ShieldCheck],
  secret: [Cat], secretPublicPrice: [Cat, Tag], secretNoQuestion: [Cat, MessageCircleOff],
};

/** Значок типа вопроса; подпись типа даёт окружение (title/aria-label), поэтому значок скрыт от скринридеров. */
export function TypeIcon({ type, className }: { type: QuestionType; className?: string }) {
  if (!icons[type].length) return null;
  return <span aria-hidden="true" className={cn('inline-flex items-center gap-0.5', className)}>
    {icons[type].map((Icon, i) => <Icon key={i} className="size-3.5" />)}
  </span>;
}
