import { Check, LayoutGrid, X } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { Player } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { formatDelta, formatScore, parseScoreInput } from '@/lib/format';
import { playerBg } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { Kbd } from '@/ui/kbd';
import { OfflineMark } from '@/ui/offline-mark';
import { PlayerDot } from '@/ui/player-dot';
import { HOTKEY_LABELS } from './hotkeys.ts';

interface ScorePanelProps {
  players: readonly Player[];
  chooserId: string | null;
  answeringId: string | null;
  /** Изменение счёта за текущий вопрос по игрокам. */
  deltas: ReadonlyMap<string, number>;
  /** Можно ли сейчас назначить выбирающего (заставка, табло, вопрос). */
  canSetChooser: boolean;
  busy: boolean;
  run: (intent: HostIntent) => Promise<boolean>;
  /** Своя подсказка внизу вместо подсказки о правке (конец игры). */
  hint?: string | undefined;
  /** Удалить отключённого игрока. */
  remove: (playerId: string) => void;
  /** Над списком: запросы «Это я». */
  children?: React.ReactNode;
}

/** Панель «Счёт» справа (HostScorePanel): отметка отвечающего и выбирающего, дельта за вопрос, правка по клику. */
export function ScorePanel({ players, chooserId, answeringId, deltas, canSetChooser, busy, run, hint, remove, children }: ScorePanelProps) {
  return (
    <aside aria-label={m.host_score_title()} className="flex w-[300px] shrink-0 flex-col gap-1.5 overflow-y-auto rounded-xl bg-stage p-4">
      <h2 className="mb-1.5 text-[13px] font-semibold text-haze">{m.host_score_title()}</h2>
      {children}
      <ul className="flex flex-col gap-1.5">
        {players.map((player) => (
          <ScoreRow
            key={player.id}
            player={player}
            mark={player.id === answeringId ? m.host_score_answering() : player.id === chooserId ? m.host_score_choosing() : null}
            active={player.id === (answeringId ?? chooserId)}
            delta={deltas.get(player.id) ?? 0}
            canAssign={canSetChooser && player.id !== chooserId}
            busy={busy}
            run={run}
            remove={remove}
          />
        ))}
      </ul>
      <span className="flex-1" />
      {canSetChooser && (
        <p className="mb-1 flex items-center gap-2 text-[11px] text-haze">
          <span aria-hidden="true" className="inline-flex size-[22px] items-center justify-center rounded-md bg-muted">
            <LayoutGrid className="size-3" />
          </span>
          {m.host_score_assign_hint()}
        </p>
      )}
      <p className="text-[11px] leading-relaxed text-haze">
        {hint ?? (
          <>
            {m.host_score_hint_edit()} · <Kbd>{HOTKEY_LABELS.undo()}</Kbd> {m.host_score_hint_undo()}
          </>
        )}
      </p>
    </aside>
  );
}

interface ScoreRowProps {
  player: Player;
  mark: string | null;
  active: boolean;
  delta: number;
  canAssign: boolean;
  busy: boolean;
  run: (intent: HostIntent) => Promise<boolean>;
  remove: (playerId: string) => void;
}

function ScoreRow({ player, mark, active, delta, canAssign, busy, run, remove }: ScoreRowProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const inputId = useId();

  function open() {
    setValue(String(player.score));
    setInvalid(false);
    setEditing(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const score = parseScoreInput(value);
    if (score === null) {
      setInvalid(true);
      return;
    }
    if (await run({ type: 'adjustScore', playerId: player.id, score })) setEditing(false);
  }

  return (
    <li className={cn(
      'flex flex-col gap-2 rounded-lg px-3 py-2.5',
      active ? cn(playerBg(player.color), 'text-ink') : 'bg-bar',
      !player.connected && 'opacity-70',
    )}>
      <div className="flex items-center gap-2.5">
        <PlayerDot color={player.color} className={cn('size-2.5', active && 'bg-ink')} />
        <span className="min-w-0 truncate font-medium">
          {player.name}
          {mark && <span className="sr-only"> {mark}</span>}
        </span>
        {!player.connected && <OfflineMark className={active ? undefined : 'text-haze'} />}
        <span className="flex-1" />
        {delta !== 0 && <span className={cn('font-mono text-xs', !active && 'text-haze')}>{formatDelta(delta)}</span>}
        <button
          type="button"
          aria-label={m.host_score_edit({ name: player.name })}
          aria-expanded={editing}
          onClick={() => (editing ? setEditing(false) : open())}
          className={cn(
            'rounded font-mono text-[15px] font-semibold outline-none focus-visible:ring-[3px]',
            active ? 'hover:bg-ink/15 focus-visible:ring-ink' : 'hover:text-primary focus-visible:ring-ring/50',
          )}
        >
          {formatScore(player.score)}
        </button>
        {!player.connected && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            aria-label={m.host_lobby_kick({ name: player.name })}
            title={m.host_lobby_kick({ name: player.name })}
            className={cn(
              'size-7 rounded-md p-0',
              active ? 'text-ink hover:bg-ink/15 hover:text-ink dark:hover:bg-ink/15 focus-visible:ring-ink' : 'text-haze',
            )}
            onClick={() => remove(player.id)}
          >
            <X aria-hidden="true" className="size-3.5" />
          </Button>
        )}
        {canAssign && (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            aria-label={m.host_score_set_chooser({ name: player.name })}
            title={m.host_score_set_chooser({ name: player.name })}
            className="size-7 rounded-md p-0 text-haze"
            onClick={() => void run({ type: 'setChooser', playerId: player.id })}
          >
            <LayoutGrid aria-hidden="true" className="size-3.5" />
          </Button>
        )}
      </div>
      {editing && (
        <form
          onSubmit={(event) => void submit(event)}
          className={cn('flex items-start gap-2', active && 'rounded-md bg-bar p-2 text-paper')}
          noValidate
        >
          <div className="flex-1">
            <label htmlFor={inputId} className="sr-only">
              {m.host_score_new_label({ name: player.name })}
            </label>
            <Input
              id={inputId}
              value={value}
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              aria-invalid={invalid}
              aria-describedby={invalid ? `${inputId}-error` : undefined}
              className="font-mono tabular-nums"
              onChange={(event) => {
                setValue(event.target.value);
                setInvalid(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setEditing(false);
              }}
            />
            {invalid && (
              <p id={`${inputId}-error`} role="alert" className="mt-1 text-xs text-destructive">
                {m.host_score_invalid()}
              </p>
            )}
          </div>
          <Button type="submit" size="icon" disabled={busy} aria-label={m.host_score_save()}>
            <Check aria-hidden="true" />
          </Button>
          <Button type="button" size="icon" variant="secondary" aria-label={m.host_score_cancel_edit()} onClick={() => setEditing(false)}>
            <X aria-hidden="true" />
          </Button>
        </form>
      )}
    </li>
  );
}
