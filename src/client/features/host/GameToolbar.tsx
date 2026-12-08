import { SkipForward, Undo2 } from 'lucide-react';
import type { HostView } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/ui/alert-dialog';
import { Button } from '@/ui/button';
import { HOTKEY_ARIA, HOTKEY_LABELS } from './hotkeys.ts';
import { Kbd } from './Kbd.tsx';

interface GameToolbarProps {
  view: HostView;
  busy: boolean;
  run: (intent: HostIntent) => Promise<boolean>;
}

/** Отмена последнего действия и пропуск раунда (с подтверждением). */
export function GameToolbar({ view, busy, run }: GameToolbarProps) {
  const roundName = view.phase.kind === 'finished' || view.phase.kind === 'lobby' ? null : view.phase.round.name;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!view.canUndo || busy}
        aria-keyshortcuts={HOTKEY_ARIA.undo}
        onClick={(event) => {
          event.currentTarget.blur();
          void run({ type: 'undo' });
        }}
      >
        <Undo2 aria-hidden="true" />
        Отменить
        <Kbd>{HOTKEY_LABELS.undo}</Kbd>
      </Button>

      {roundName !== null && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="ghost" size="sm" disabled={busy}>
              <SkipForward aria-hidden="true" />
              Пропустить раунд
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Пропустить раунд?</AlertDialogTitle>
              <AlertDialogDescription>
                Раунд «{roundName}» закончится сразу, неиграные вопросы останутся неиграными. Это можно отменить кнопкой «Отменить».
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Не пропускать</AlertDialogCancel>
              <AlertDialogAction onClick={() => void run({ type: 'skipRound' })}>Пропустить раунд</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
