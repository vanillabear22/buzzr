import type { BuzzView, PlayerPublic } from '../../../shared/game/index.ts';
import { formatLag } from './format.ts';
import { PlayerTag } from './PlayerTag.tsx';

interface BuzzListProps {
  buzzes: readonly BuzzView[];
  falseStarts: readonly string[];
  excluded: readonly string[];
  answeringId: string | null;
  players: readonly PlayerPublic[];
  /** Кнопки открыты и никто ещё не нажал. */
  waiting: boolean;
}

/** Нажатия по порядку с отставанием от первого, фальстарты и те, кто уже не отвечает. */
export function BuzzList({ buzzes, falseStarts, excluded, answeringId, players, waiting }: BuzzListProps) {
  const byId = new Map(players.map((player) => [player.id, player]));
  if (buzzes.length === 0 && falseStarts.length === 0 && excluded.length === 0 && !waiting) return null;

  return (
    <section aria-label="Нажатия" className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-muted-foreground">Нажатия</h3>
      {buzzes.length > 0 ? (
        <ol className="flex flex-col gap-1">
          {buzzes.map((buzz, index) => (
            <li key={buzz.playerId} className="flex items-center gap-3 text-sm">
              <PlayerTag player={byId.get(buzz.playerId)} className="min-w-0 flex-1" />
              {buzz.playerId === answeringId && <span className="text-xs text-muted-foreground">отвечает</span>}
              <span className="font-mono text-xs tabular-nums text-muted-foreground">{index === 0 ? 'первый' : formatLag(buzz.lagMs)}</span>
            </li>
          ))}
        </ol>
      ) : (
        waiting && <p className="text-sm text-muted-foreground">Пока никто не нажал.</p>
      )}
      {falseStarts.length > 0 && <PlayerLine label="Фальстарт" ids={falseStarts} byId={byId} />}
      {excluded.length > 0 && <PlayerLine label="Уже не отвечают" ids={excluded} byId={byId} />}
    </section>
  );
}

function PlayerLine({ label, ids, byId }: { label: string; ids: readonly string[]; byId: Map<string, PlayerPublic> }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="text-muted-foreground">{label}:</span>
      {ids.map((id) => (
        <PlayerTag key={id} player={byId.get(id)} />
      ))}
    </p>
  );
}
