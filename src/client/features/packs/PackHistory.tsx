import { useEffect, useState } from 'react';
import type { PackHistoryEntry } from '../../../shared/protocol/index.ts';
import { describeError } from '@/lib/ack';
import { formatBytes, plural } from '@/lib/format';
import { call } from '@/lib/socket';
import { Button } from '@/ui/button';
import { DisclosureSummary } from './Disclosure.tsx';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/ui/alert-dialog';

const playedDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

export function PackHistory({ ready, selectingDisabled }: { ready: boolean; selectingDisabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<PackHistoryEntry[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [deletion, setDeletion] = useState<PackHistoryEntry | 'all' | null>(null);

  useEffect(() => {
    if (!open || !ready) return;
    let active = true;
    call('host:packHistory', {}).then(
      ({ entries }) => { if (active) { setEntries(entries); setError(''); } },
      (error: unknown) => { if (active) setError(describeError(error)); },
    );
    return () => { active = false; };
  }, [open, ready, refresh]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (error) {
      setError(describeError(error));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deletion) return;
    if (deletion === 'all') await call('host:clearPackHistory', {});
    else await call('host:deleteHistoryPack', { id: deletion.id });
    setEntries(list => deletion === 'all' ? [] : list?.filter(entry => entry.id !== deletion.id) ?? []);
  }

  return (
    <details className="group rounded-xl border bg-card px-6 py-4" onToggle={event => setOpen(event.currentTarget.open)}>
      <DisclosureSummary className="text-base leading-none font-semibold">История пакетов</DisclosureSummary>
      {open && <div className="mt-4 space-y-3">
        {error && <div role="alert" className="flex items-center gap-3 text-sm">
          {error}
          <Button size="sm" variant="outline" disabled={!ready || busy} onClick={() => setRefresh(refresh + 1)}>Обновить</Button>
        </div>}
        {!error && entries === null && <p role="status">Загружаем историю…</p>}
        {entries?.length === 0 && <p className="text-sm text-muted-foreground">Здесь появятся пакеты, с которыми вы начали игру.</p>}
        {entries && entries.length > 0 && <>
          <ul className="divide-y border-y">
            {entries.map(entry => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <h3 className="font-semibold wrap-anywhere">{entry.name}</h3>
                <p className="text-sm text-muted-foreground">
                  {formatBytes(entry.sizeBytes)} · {entry.rounds} {plural(entry.rounds, ['раунд', 'раунда', 'раундов'])} · {entry.questions} {plural(entry.questions, ['вопрос', 'вопроса', 'вопросов'])}
                </p>
                <p className="text-sm text-muted-foreground">Последняя игра · <time dateTime={entry.lastPlayedAt}>{playedDate.format(new Date(entry.lastPlayedAt))}</time></p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={!ready || busy || selectingDisabled} onClick={() => void run(() => call('host:selectHistoryPack', { id: entry.id }))}>Выбрать пакет</Button>
                <Button size="sm" variant="ghost" disabled={!ready || busy} onClick={() => setDeletion(entry)}>Удалить</Button>
              </div>
            </li>)}
          </ul>
          <Button size="sm" variant="outline" disabled={!ready || busy} onClick={() => setDeletion('all')}>Очистить всё</Button>
        </>}
      </div>}
      <AlertDialog open={deletion !== null} onOpenChange={open => { if (!open) setDeletion(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deletion === 'all' ? 'Очистить историю пакетов?' : 'Удалить пакет из истории?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {deletion === 'all' ? 'Buzzr удалит все архивы из истории.' : `Buzzr удалит «${deletion?.name ?? ''}» из истории.`} Исходные файлы и пакет текущей комнаты сохранятся.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void run(remove)}>{deletion === 'all' ? 'Очистить историю' : 'Удалить пакет'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </details>
  );
}
