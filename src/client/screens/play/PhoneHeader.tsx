import { m } from '@/i18n';
import { formatScore } from '@/lib/format';

/** Строка телефона в игре (PhoneHeader): «имя · раунд … счёт». Счёт скрыт, если ведущий его спрятал. */
export function PhoneHeader({ name, phase, score }: { name: string; phase: string; score: number | null }) {
  return (
    <header className="flex h-10 shrink-0 items-center gap-2.5 rounded-full bg-ink/10 px-[18px] text-sm">
      <span className="min-w-0 truncate text-[15px] font-semibold">{name}</span>
      <span aria-hidden="true">·</span>
      <span className="shrink-0">{phase}</span>
      <span className="flex-1" />
      {score !== null && (
        <span className="font-mono text-[15px] font-semibold">
          <span className="sr-only">{m.game_score_aria()} </span>
          {formatScore(score)}
        </span>
      )}
    </header>
  );
}
