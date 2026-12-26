import { Cat, Coins, Gavel, Gift, ShieldCheck, Tag, Users, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { QuestionType } from '../../../shared/pack/schema.ts';

// Обычный вопрос не отмечаем.
const icons: Record<QuestionType, LucideIcon | null> = {
  simple: null, stake: Gavel, noRisk: ShieldCheck,
  secret: Cat, secretPublicPrice: Tag, secretNoQuestion: Gift, forAll: Users, stakeAll: Coins,
};

/** Значок типа вопроса; подпись типа даёт окружение (title/aria-label), поэтому значок скрыт от скринридеров. */
export function TypeIcon({ type, className }: { type: QuestionType; className?: string }) {
  const Icon = icons[type];
  // Размер прямо на svg: иначе его перебьёт размер svg по умолчанию у Button.
  return Icon && <Icon aria-hidden="true" className={cn('size-3.5', className)} />;
}
