import { Check, TriangleAlert, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { PackSummary } from '../../../shared/protocol/index.ts';
import { describeError } from '@/lib/ack';
import { formatBytes, formatDate, plural } from '@/lib/format';
import { call } from '@/lib/socket';
import { useGameStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog';
import { Badge } from '@/ui/badge';
import { Button } from '@/ui/button';
import { UploadPanel } from './UploadPanel';

interface PackLibraryProps {
  hostToken: string;
  /** Выбранный в комнате пакет (из HostView). */
  selectedId: string | null;
}

/** Библиотека пакетов пульта: список, загрузка, выбор для игры, удаление с подтверждением. */
export function PackLibrary({ hostToken, selectedId }: PackLibraryProps) {
  const connected = useGameStore((s) => s.connected);
  const [packs, setPacks] = useState<PackSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<PackSummary | null>(null);

  const reload = useCallback(async () => {
    try {
      const { packs: list } = await call('packs:list', {});
      setPacks(list);
    } catch (e) {
      setError(describeError(e));
    }
  }, []);

  useEffect(() => {
    if (!connected) return;
    let active = true;
    call('packs:list', {}).then(
      ({ packs: list }) => active && setPacks(list),
      (e: unknown) => active && setError(describeError(e)),
    );
    return () => {
      active = false;
    };
  }, [connected]);

  async function select(pack: PackSummary) {
    setError(null);
    try {
      await call('host:selectPack', { packId: pack.id });
    } catch (e) {
      setError(describeError(e));
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    const target = toDelete;
    setToDelete(null);
    setError(null);
    try {
      await call('packs:delete', { packId: target.id });
      await reload();
    } catch (e) {
      setError(describeError(e));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <UploadPanel hostToken={hostToken} onUploaded={() => void reload()} />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {packs === null ? (
        <p className="text-sm text-muted-foreground">Загружаем библиотеку…</p>
      ) : packs.length === 0 ? (
        <p className="text-sm text-muted-foreground">Библиотека пуста. Загрузите пакет .siq, чтобы выбрать его для игры.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {packs.map((pack) => {
            const selected = pack.id === selectedId;
            return (
              <li
                key={pack.id}
                className={cn(
                  'flex items-center gap-3 rounded-md border px-3 py-2',
                  selected ? 'border-ring bg-accent' : 'border-border',
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{pack.name}</span>
                    {selected && <Badge variant="secondary">Выбран</Badge>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {pack.rounds} {plural(pack.rounds, ['раунд', 'раунда', 'раундов'])} · {pack.questions}{' '}
                    {plural(pack.questions, ['вопрос', 'вопроса', 'вопросов'])} · {formatBytes(pack.sizeBytes)} · {formatDate(pack.importedAt)}
                  </p>
                  {pack.warnings > 0 && (
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <TriangleAlert className="size-3" aria-hidden="true" />
                      {pack.warnings} {plural(pack.warnings, ['предупреждение', 'предупреждения', 'предупреждений'])} импорта
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={selected ? 'secondary' : 'default'}
                  disabled={selected}
                  aria-label={selected ? `Пакет «${pack.name}» выбран` : `Выбрать пакет «${pack.name}»`}
                  onClick={() => void select(pack)}
                >
                  {selected ? <Check aria-hidden="true" /> : null}
                  {selected ? 'Выбран' : 'Выбрать'}
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Удалить пакет «${pack.name}»`}
                  onClick={() => setToDelete(pack)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить пакет «{toDelete?.name}»?</AlertDialogTitle>
            <AlertDialogDescription>Файл пакета и его медиа будут удалены с этого компьютера. Отменить нельзя.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmDelete()}>Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
