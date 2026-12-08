import type { HostView } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { FinalStatus } from '@/features/bids/FinalStatus';
import { RemoveThemeButtons } from '@/features/bids/FinalControls';
import { SpecialControls } from '@/features/bids/SpecialControls';
import { specialStatus } from '@/features/bids/status';
import { m } from '@/i18n';
import { formatScore } from '@/lib/format';
import { AnswerBlock } from '@/features/host/AnswerBlock';
import { ContentList } from '@/features/host/ContentList';
import { finalNextState, firstUnjudged, HOTKEY_ARIA, HOTKEY_LABELS } from '@/features/host/hotkeys';
import { Kbd } from '@/features/host/Kbd';
import { StepTimer } from '@/features/host/StepTimer';
import { Button } from '@/ui/button';
import { PlayerName } from '@/ui/player-dot';

export function renderStageControls(view: HostView, run: (intent: HostIntent) => Promise<boolean>, busy: boolean) {
  const { phase, players } = view;
  if (phase.kind === 'question' && phase.controls.kind !== 'none') return <section className="grid gap-3">
    <h3>{specialStatus(phase, players)}</h3>
    <SpecialControls controls={phase.controls} players={players} busy={busy} send={intent => void run(intent)} />
  </section>;
  if (phase.kind !== 'final') return null;
  const next = finalNextState(phase);
  const judgeId = phase.step.kind === 'judge' ? firstUnjudged(phase.entries) : null;
  const answerOnScreen = phase.step.kind === 'reveal' && phase.answerContent.some(item => item.kind !== 'html');
  return <section className="grid gap-4 rounded-lg border p-4">
    <FinalStatus phase={phase} players={players} host />
    {phase.timer && <StepTimer timer={phase.timer} label={m.host_timer_turn()} />}
    {phase.step.kind === 'remove' && <RemoveThemeButtons themes={phase.themes} busy={busy} size="host"
      onRemove={themeIndex => void run({ type: 'removeTheme', themeIndex })} />}
    {phase.content.length > 0 && (
      <ContentList items={phase.content} packId={view.pack?.id} mediaContext={answerOnScreen ? null : view.mediaContext} />
    )}
    {phase.themeName && <AnswerBlock answers={phase.answers} comment={phase.comment}>
      {phase.answerContent.length > 0 && (
        <ContentList items={phase.answerContent} packId={view.pack?.id} mediaContext={answerOnScreen ? view.mediaContext : null} />
      )}
    </AnswerBlock>}
    {phase.entries.length > 0 && <ul aria-label={m.host_stage_answers_label()} className="grid gap-2">{phase.entries.map(entry => {
      const current = entry.playerId === judgeId;
      return <li key={entry.playerId} className={`grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center ${current ? 'border-foreground bg-accent' : 'border-border'}`}>
        <div className="grid min-w-0 gap-0.5">
          <PlayerName withDot player={players.find(p => p.id === entry.playerId)} className="text-base text-muted-foreground" />
          <p className="text-lg font-semibold wrap-anywhere">{entry.answer || (phase.step.kind === 'answer' ? m.host_stage_answer_missing() : m.host_stage_no_answer())}</p>
          <p className="text-sm text-muted-foreground">{m.host_stage_stake({ stake: entry.stake === null ? '—' : formatScore(entry.stake) })}</p>
        </div>
        {phase.step.kind === 'judge' && <div className="flex gap-2">{[true, false].map(correct => <Button key={String(correct)} disabled={busy}
          aria-pressed={entry.verdict === correct} variant={entry.verdict === correct ? 'default' : 'outline'}
          aria-keyshortcuts={current ? HOTKEY_ARIA[correct ? 'correct' : 'wrong'] : undefined}
          onClick={() => void run({ type: 'finalJudge', playerId: entry.playerId, correct })}>
          {correct ? m.host_action_correct() : m.host_action_wrong()}{current && <Kbd>{HOTKEY_LABELS[correct ? 'correct' : 'wrong']()}</Kbd>}
        </Button>)}</div>}
      </li>;
    })}</ul>}
    {next.visible && <div className="grid gap-2">
      <Button size="lg" disabled={busy || !next.enabled} aria-describedby={next.reason ? 'final-next-reason' : undefined}
        aria-keyshortcuts={HOTKEY_ARIA.next} onClick={() => void run({ type: 'next' })}>
        {next.label}{next.enabled && <Kbd>{HOTKEY_LABELS.next()}</Kbd>}
      </Button>
      {next.reason && <p id="final-next-reason" className="text-sm text-muted-foreground">{next.reason}</p>}
    </div>}
  </section>;
}
