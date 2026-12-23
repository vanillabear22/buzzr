import { Check, X } from 'lucide-react';
import type { HostView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { call } from '@/lib/socket';
import { Button } from '@/ui/button';
import { PlayerDot } from '@/ui/player-dot';

/** Запросы «Это я» с телефонов: вернуть место отключённого игрока или отказать. */
export function ClaimRequests({ view, disabled = false }: { view: HostView; disabled?: boolean }) {
  const { run, busy, error } = useAsyncAction();
  if (view.claims.length === 0) return null;
  const resolve = (claimId: string, accept: boolean) => void run(() => call('host:resolveClaim', { claimId, accept }));
  return (
    <section aria-label={m.host_claims_title()} className="flex flex-col gap-1.5">
      {view.claims.map((claim) => {
        const player = view.players.find((item) => item.id === claim.playerId);
        if (!player) return null;
        return (
          <div key={claim.id} role="alert" className="flex items-center gap-2 rounded-lg bg-accent px-3 py-2">
            <PlayerDot color={player.color} decorative />
            <span className="min-w-0 flex-1 text-sm">{m.host_claim_request({ name: player.name })}</span>
            <Button type="button" size="icon-sm" disabled={busy || disabled} aria-label={m.host_claim_accept({ name: player.name })}
              title={m.host_claim_accept({ name: player.name })} onClick={() => resolve(claim.id, true)}>
              <Check aria-hidden="true" />
            </Button>
            <Button type="button" size="icon-sm" variant="secondary" disabled={busy || disabled} aria-label={m.host_claim_reject({ name: player.name })}
              title={m.host_claim_reject({ name: player.name })} onClick={() => resolve(claim.id, false)}>
              <X aria-hidden="true" />
            </Button>
          </div>
        );
      })}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </section>
  );
}
