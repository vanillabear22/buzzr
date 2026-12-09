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
import { m } from '@/i18n';
import { Button } from '@/ui/button';
import { HOTKEY_ARIA, HOTKEY_LABELS } from './hotkeys.ts';
import { Kbd } from './Kbd.tsx';

interface GameToolbarProps {
  view: HostView;
  busy: boolean;
  run: (intent: HostIntent) => Promise<boolean>;
}

/** Отмена последнего действия, пропуск раунда и досрочное завершение игры. */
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
        {m.host_toolbar_undo()}
        <Kbd>{HOTKEY_LABELS.undo()}</Kbd>
      </Button>

      {roundName !== null && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="ghost" size="sm" disabled={busy}>
              <SkipForward aria-hidden="true" />
              {m.host_toolbar_skip_round()}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{m.host_toolbar_skip_title()}</AlertDialogTitle>
              <AlertDialogDescription>
                {m.host_toolbar_skip_description({ name: roundName })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{m.host_toolbar_skip_cancel()}</AlertDialogCancel>
              <AlertDialogAction onClick={() => void run({ type: 'skipRound' })}>{m.host_toolbar_skip_round()}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {roundName !== null && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="ghost" size="sm" disabled={busy} className="text-destructive hover:text-destructive">
              {m.host_toolbar_finish_game()}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{m.host_toolbar_finish_title()}</AlertDialogTitle>
              <AlertDialogDescription>{m.host_toolbar_finish_description()}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{m.host_toolbar_finish_cancel()}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" disabled={busy} onClick={() => void run({ type: 'finishGame' })}>
                {m.host_toolbar_finish_game()}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
