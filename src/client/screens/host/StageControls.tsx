import type { HostView } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { FinalStatus } from '@/features/bids/FinalStatus';
import { RemoveThemeButtons } from '@/features/bids/FinalControls';
import { SpecialControls } from '@/features/bids/SpecialControls';
import { specialStatus } from '@/features/bids/status';
import { ContentList } from '@/features/host/ContentList';
import { finalNextState, firstUnjudged, HOTKEY_ARIA, HOTKEY_LABELS } from '@/features/host/hotkeys';
import { Kbd } from '@/features/host/Kbd';
import { PlayerTag } from '@/features/host/PlayerTag';
import { StepTimer } from '@/features/host/StepTimer';
import { Button } from '@/ui/button';

export function renderStageControls(view: HostView, run: (intent: HostIntent) => Promise<boolean>, busy: boolean) {
  const { phase, players } = view;
  if (phase.kind === 'question' && phase.controls.kind !== 'none') return <section className="grid gap-3">
    <h3>{specialStatus(phase, players)}</h3>
    <SpecialControls controls={phase.controls} players={players} busy={busy} send={intent => void run(intent)} />
  </section>;
  if (phase.kind !== 'final') return null;
  const next = finalNextState(phase);
  const judgeId = phase.step.kind === 'judge' ? firstUnjudged(phase.entries) : null;
  const answers = phase.answers.map((answer) => answer.trim()).filter((answer) => answer !== '');
  const comment = phase.comment?.trim();
  return <section className="grid gap-4 rounded-lg border p-4">
    <FinalStatus phase={phase} players={players} host />
    {phase.timer && <StepTimer timer={phase.timer} label="Время на ход" />}
    {phase.step.kind === 'remove' && <RemoveThemeButtons themes={phase.themes} busy={busy} size="host"
      onRemove={themeIndex => void run({ type: 'removeTheme', themeIndex })} />}
    {phase.content.length > 0 && <ContentList items={phase.content} packId={view.pack?.id} />}
    {phase.themeName && <section aria-label="Ответ" className="flex flex-col gap-2 rounded-md border border-border p-3">
      <h3 className="text-sm font-medium text-muted-foreground">Правильный ответ</h3>
      {answers.length > 0
        ? <ul className="flex flex-col gap-0.5">{answers.map(answer => <li key={answer} className="text-xl font-semibold leading-snug">{answer}</li>)}</ul>
        : <p className="text-sm text-muted-foreground">В пакете ответ не указан.</p>}
      {comment && <p className="text-sm"><span className="text-muted-foreground">Комментарий: </span>{comment}</p>}
    </section>}
    {phase.entries.length > 0 && <ul aria-label="Ответы игроков" className="grid gap-2">{phase.entries.map(entry => {
      const current = entry.playerId === judgeId;
      return <li key={entry.playerId} className={`grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center ${current ? 'border-foreground bg-accent' : 'border-border'}`}>
        <div className="grid min-w-0 gap-0.5">
          <PlayerTag player={players.find(p => p.id === entry.playerId)} className="text-base" />
          <p className="text-lg font-semibold wrap-anywhere">{entry.answer || (phase.step.kind === 'answer' ? 'Ответ не получен' : 'Нет ответа')}</p>
          <p className="text-sm text-muted-foreground">Ставка: {entry.stake ?? '—'}</p>
        </div>
        {phase.step.kind === 'judge' && <div className="flex gap-2">{[true, false].map(correct => <Button key={String(correct)} disabled={busy}
          aria-pressed={entry.verdict === correct} variant={entry.verdict === correct ? 'default' : 'outline'}
          aria-keyshortcuts={current ? HOTKEY_ARIA[correct ? 'correct' : 'wrong'] : undefined}
          onClick={() => void run({ type: 'finalJudge', playerId: entry.playerId, correct })}>
          {correct ? 'Верно' : 'Неверно'}{current && <Kbd>{HOTKEY_LABELS[correct ? 'correct' : 'wrong']}</Kbd>}
        </Button>)}</div>}
      </li>;
    })}</ul>}
    {next.visible && <div className="grid gap-2">
      <Button size="lg" disabled={busy || !next.enabled} aria-describedby={next.reason ? 'final-next-reason' : undefined}
        aria-keyshortcuts={HOTKEY_ARIA.next} onClick={() => void run({ type: 'next' })}>
        {next.label}{next.enabled && <Kbd>{HOTKEY_LABELS.next}</Kbd>}
      </Button>
      {next.reason && <p id="final-next-reason" className="text-sm text-muted-foreground">{next.reason}</p>}
    </div>}
  </section>;
}
