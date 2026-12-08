import { m } from '@/i18n';
import { useState } from 'react';
import type { PackHistoryEntry } from '../../../shared/protocol/index.ts';
import { formatBytes, formatDate, packStatsLine } from '@/lib/format';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useCallEffect } from '@/lib/hooks/use-call-effect';
import { describeError } from '@/lib/ack';
import { call } from '@/lib/socket';
import { Button } from '@/ui/button';
import { DisclosureSummary } from './Disclosure.tsx';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/ui/alert-dialog';

const PLAYED_DATE: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' };

export function PackHistory({ ready, selectingDisabled }: { ready: boolean; selectingDisabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<PackHistoryEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { run, busy, error: actionError } = useAsyncAction();
  const [refresh, setRefresh] = useState(0);
  const [deletion, setDeletion] = useState<PackHistoryEntry | 'all' | null>(null);

  useCallEffect(
    () => (open && ready ? call('host:packHistory', {}) : null),
    {
      onResult: ({ entries }) => { setEntries(entries); setLoadError(null); },
      onError: (error) => setLoadError(describeError(error)),
    },
    [open, ready, refresh],
  );

  async function remove() {
    if (!deletion) return;
    if (deletion === 'all') await call('host:clearPackHistory', {});
    else await call('host:deleteHistoryPack', { id: deletion.id });
    setEntries(list => deletion === 'all' ? [] : list?.filter(entry => entry.id !== deletion.id) ?? []);
  }

  return (
    <details className="group rounded-xl border bg-card px-6 py-4" onToggle={event => setOpen(event.currentTarget.open)}>
      <DisclosureSummary className="text-base leading-none font-semibold">{m.packs_history_title()}</DisclosureSummary>
      {open && <div className="mt-4 space-y-3">
        {loadError && <div role="alert" className="flex items-center gap-3 text-sm">
          {loadError}
          <Button size="sm" variant="outline" disabled={!ready || busy} onClick={() => { setLoadError(null); setRefresh(refresh + 1); }}>{m.packs_refresh()}</Button>
        </div>}
        {actionError && <p role="alert" className="text-sm">{actionError}</p>}
        {!loadError && entries === null && <p role="status">{m.packs_history_loading()}</p>}
        {entries?.length === 0 && <p className="text-sm text-muted-foreground">{m.packs_history_empty()}</p>}
        {entries && entries.length > 0 && <>
          <ul className="divide-y border-y">
            {entries.map(entry => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <h3 className="font-semibold wrap-anywhere">{entry.name}</h3>
                <p className="text-sm text-muted-foreground">
                  {formatBytes(entry.sizeBytes)} · {packStatsLine({ rounds: entry.rounds, questions: entry.questions })}
                </p>
                <p className="text-sm text-muted-foreground">{m.packs_last_played()} · <time dateTime={entry.lastPlayedAt}>{formatDate(entry.lastPlayedAt, PLAYED_DATE)}</time></p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={!ready || busy || selectingDisabled} onClick={() => void run(() => call('host:selectHistoryPack', { id: entry.id }))}>{m.packs_select()}</Button>
                <Button size="sm" variant="ghost" disabled={!ready || busy} onClick={() => setDeletion(entry)}>{m.packs_delete()}</Button>
              </div>
            </li>)}
          </ul>
          <Button size="sm" variant="outline" disabled={!ready || busy} onClick={() => setDeletion('all')}>{m.packs_clear_all()}</Button>
        </>}
      </div>}
      <AlertDialog open={deletion !== null} onOpenChange={open => { if (!open) setDeletion(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deletion === 'all' ? m.packs_clear_title() : m.packs_delete_title()}</AlertDialogTitle>
            <AlertDialogDescription>
              {deletion === 'all' ? m.packs_clear_body() : m.packs_delete_body({ name: deletion?.name ?? '' })} {m.packs_delete_note()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.packs_cancel()}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void run(remove)}>{deletion === 'all' ? m.packs_clear_confirm() : m.packs_delete_confirm()}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </details>
  );
}
