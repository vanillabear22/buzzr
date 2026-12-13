import { m } from '@/i18n';
import { useState } from 'react';
import type { PackHistoryEntry } from '../../../shared/protocol/index.ts';
import { formatBytes, formatDate, formatRelative, packStatsLine } from '@/lib/format';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useCallEffect } from '@/lib/hooks/use-call-effect';
import { describeError } from '@/lib/ack';
import { call } from '@/lib/socket';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/panel';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/ui/alert-dialog';

const PLAYED_DATE: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' };
/** Сколько последних пакетов видно в карточке лобби; полный список с удалением — в «Все». */
const RECENT = 3;

const rowButton = 'text-[13px] font-semibold text-haze';

/** История пакетов (HostLobbyHistory): последние пакеты в лобби, полный список с удалением — в панели «Все». */
export function PackHistory({ ready, selectingDisabled }: { ready: boolean; selectingDisabled: boolean }) {
  const [entries, setEntries] = useState<PackHistoryEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { run, busy, error: actionError } = useAsyncAction();
  const [refresh, setRefresh] = useState(0);
  const [allOpen, setAllOpen] = useState(false);
  const [deletion, setDeletion] = useState<PackHistoryEntry | 'all' | null>(null);
  // «вчера» считается от момента загрузки списка, а не от каждой перерисовки
  const [now, setNow] = useState(() => Date.now());

  useCallEffect(
    () => (ready ? call('host:packHistory', {}) : null),
    {
      onResult: ({ entries }) => { setEntries(entries); setLoadError(null); setNow(Date.now()); },
      onError: (error) => setLoadError(describeError(error)),
    },
    [ready, refresh],
  );

  async function remove() {
    if (!deletion) return;
    if (deletion === 'all') await call('host:clearPackHistory', {});
    else await call('host:deleteHistoryPack', { id: deletion.id });
    setEntries(list => deletion === 'all' ? [] : list?.filter(entry => entry.id !== deletion.id) ?? []);
  }

  const select = (entry: PackHistoryEntry) => void run(() => call('host:selectHistoryPack', { id: entry.id }));
  const selectDisabled = !ready || busy || selectingDisabled;

  return (
    <section aria-labelledby="pack-history-heading" className="flex flex-col gap-2 rounded-xl bg-stage p-5">
      <div className="mb-1 flex h-[34px] items-center">
        <h2 id="pack-history-heading" className="text-[13px] font-semibold text-haze">{m.packs_history_title()}</h2>
        <span className="flex-1" />
        {entries && entries.length > 0 && (
          <Button type="button" variant="ghost" size="sm" className={rowButton} onClick={() => setAllOpen(true)}>
            {m.packs_history_all({ count: entries.length })}
          </Button>
        )}
      </div>
      {loadError && (
        <div role="alert" className="flex items-center gap-3 text-sm">
          {loadError}
          <Button size="sm" variant="ghost" disabled={!ready || busy} onClick={() => { setLoadError(null); setRefresh(refresh + 1); }}>{m.packs_refresh()}</Button>
        </div>
      )}
      {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
      {!loadError && entries === null && <p role="status" className="text-sm text-haze">{m.packs_history_loading()}</p>}
      {entries?.length === 0 && <p className="text-sm text-haze">{m.packs_history_empty()}</p>}
      {entries && entries.length > 0 && (
        <ul className="flex flex-col gap-2">
          {entries.slice(0, RECENT).map((entry) => (
            <li key={entry.id} className="flex items-center gap-3 rounded-lg bg-bar py-1 pr-1 pl-3">
              <span className="min-w-0 truncate font-medium">{entry.name}</span>
              <span className="flex-1" />
              <time dateTime={entry.lastPlayedAt} title={formatDate(entry.lastPlayedAt, PLAYED_DATE)} className="shrink-0 text-xs text-haze">
                {formatRelative(entry.lastPlayedAt, now)}
              </time>
              <Button size="sm" variant="ghost" className={rowButton} disabled={selectDisabled} onClick={() => select(entry)}>
                {m.packs_select()}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Panel open={allOpen} onOpenChange={setAllOpen} title={m.packs_history_title()}
        footer={entries && entries.length > 0 && (
          <Button size="sm" variant="ghost" className={rowButton} disabled={!ready || busy} onClick={() => setDeletion('all')}>{m.packs_clear_all()}</Button>
        )}
      >
        <ul className="flex flex-col gap-2">
          {entries?.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-bar px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <h3 className="font-medium wrap-anywhere">{entry.name}</h3>
                <p className="text-xs text-haze">
                  {formatBytes(entry.sizeBytes)} · {packStatsLine({ rounds: entry.rounds, questions: entry.questions })} · {m.packs_last_played()}{' '}
                  <time dateTime={entry.lastPlayedAt}>{formatDate(entry.lastPlayedAt, PLAYED_DATE)}</time>
                </p>
              </div>
              <Button size="sm" variant="ghost" className={rowButton} disabled={selectDisabled} onClick={() => { select(entry); setAllOpen(false); }}>{m.packs_select()}</Button>
              <Button size="sm" variant="ghost" className={rowButton} disabled={!ready || busy} onClick={() => setDeletion(entry)}>{m.packs_delete()}</Button>
            </li>
          ))}
        </ul>
      </Panel>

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
    </section>
  );
}
