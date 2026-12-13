import { Check, Hand, Pencil, X } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { PlayerPublic } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { formatScore, parseScoreInput } from '@/lib/format';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/ui/card';
import { Input } from '@/ui/input';
import { PlayerDot } from '@/ui/player-dot';

interface ScorePanelProps {
  players: readonly PlayerPublic[];
  chooserId: string | null;
  answeringId: string | null;
  /** Можно ли сейчас назначить выбирающего (заставка, табло, вопрос). */
  canSetChooser: boolean;
  busy: boolean;
  run: (intent: HostIntent) => Promise<boolean>;
}

/** Игроки со счётом цветом игрока и правкой счёта. */
export function ScorePanel({ players, chooserId, answeringId, canSetChooser, busy, run }: ScorePanelProps) {
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-sm">{m.host_score_title()}</CardTitle>
      </CardHeader>
      <CardContent className="px-4">
        <ul className="divide-y divide-border">
          {players.map((player) => (
            <ScoreRow
              key={player.id}
              player={player}
              role={player.id === answeringId ? m.host_score_answering() : player.id === chooserId ? m.host_score_choosing() : null}
              canChoose={canSetChooser && player.id !== chooserId}
              busy={busy}
              run={run}
            />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

interface ScoreRowProps {
  player: PlayerPublic;
  role: string | null;
  canChoose: boolean;
  busy: boolean;
  run: (intent: HostIntent) => Promise<boolean>;
}

function ScoreRow({ player, role, canChoose, busy, run }: ScoreRowProps) {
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
    <li className="flex flex-col gap-2 py-2">
      <div className="flex items-center gap-2">
        <PlayerDot color={player.color} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{player.name}</span>
        {role && <span className="text-xs text-muted-foreground">{role}</span>}
        {!player.connected && <span className="text-xs text-destructive">{m.host_score_offline()}</span>}
        <span className={cn('font-mono text-base font-semibold tabular-nums', playerText(player.color))}>
          {formatScore(player.score)}
        </span>
        {canChoose && (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            disabled={busy}
            aria-label={m.host_score_set_chooser({ name: player.name })}
            title={m.host_score_set_chooser({ name: player.name })}
            onClick={() => void run({ type: 'setChooser', playerId: player.id })}
          >
            <Hand aria-hidden="true" />
          </Button>
        )}
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={m.host_score_edit({ name: player.name })}
          aria-expanded={editing}
          onClick={() => (editing ? setEditing(false) : open())}
        >
          <Pencil aria-hidden="true" />
        </Button>
      </div>
      {editing && (
        <form onSubmit={(event) => void submit(event)} className="flex items-start gap-2" noValidate>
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
          <Button type="button" size="icon" variant="outline" aria-label={m.host_score_cancel_edit()} onClick={() => setEditing(false)}>
            <X aria-hidden="true" />
          </Button>
        </form>
      )}
    </li>
  );
}
