import type { HostPhaseView, PlayerPublic } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { PlayerDot } from '@/ui/player-dot';
import { questionJournal } from './journal.ts';

/** Журнал текущего вопроса на пульте ведущего. */
export function HostJournal({ phase, players, hidden }: {
  phase: Extract<HostPhaseView, { kind: 'question' }>;
  players: readonly PlayerPublic[];
  hidden?: boolean;
}) {
  if (hidden) return null;
  const rows = questionJournal(phase, players);
  return (
    <section aria-label={m.host_journal_title()} className="flex shrink-0 gap-5 rounded-xl bg-stage px-5 py-3">
      <h3 className="pt-px text-xs font-semibold text-haze">{m.host_journal_title()}</h3>
      <ol className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-haze">
        {rows.map((row, index) => (
          <li key={index} className="flex flex-wrap items-center gap-y-1">
            {row.map((segment, i) =>
              'dot' in segment ? (
                <PlayerDot key={i} decorative color={segment.dot} className="size-2" />
              ) : (
                <span key={i} className="whitespace-pre-wrap">{segment.text}</span>
              ),
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
