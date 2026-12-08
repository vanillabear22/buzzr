import type { HostView } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { FinalStatus } from '@/features/bids/FinalStatus';
import { SpecialControls } from '@/features/bids/SpecialControls';
import { specialStatus } from '@/features/bids/status';
import { ContentList } from '@/features/host/ContentList';
import { StepTimer } from '@/features/host/StepTimer';
import { Button } from '@/ui/button';

export function renderStageControls(view: HostView, run: (intent: HostIntent) => Promise<boolean>, busy: boolean) {
  const { phase, players } = view;
  if (phase.kind === 'question' && phase.controls.kind !== 'none') return <section className="grid gap-3">
    <h3>{specialStatus(phase, players)}</h3>
    <SpecialControls controls={phase.controls} players={players} busy={busy} send={intent => void run(intent)} />
  </section>;
  if (phase.kind !== 'final') return null;
  return <section className="grid gap-4 rounded-lg border p-4">
    <FinalStatus phase={phase} players={players} />
    {phase.timer && <StepTimer timer={phase.timer} label="Время на ход" />}
    {phase.step.kind === 'remove' && <div className="flex flex-wrap gap-2">
      {phase.themes.filter(t => !t.removed).map(t => <Button key={t.index} disabled={busy}
        onClick={() => void run({ type: 'removeTheme', themeIndex: t.index })}>Вычеркнуть «{t.name}»</Button>)}
    </div>}
    {phase.content.length > 0 && <ContentList items={phase.content} />}
    {phase.answers.length > 0 && <p>Правильный ответ: {phase.answers.join(', ')}</p>}
    {phase.comment && <p>{phase.comment}</p>}
    <ul className="grid gap-2">{phase.entries.map(entry => <li key={entry.playerId} className="flex flex-wrap items-center gap-2">
      <strong>{players.find(p => p.id === entry.playerId)?.name}</strong>
      <span>Ставка: {entry.stake ?? '—'}</span><span>Ответ: {entry.answer || '—'}</span>
      {phase.step.kind === 'judge' && [true, false].map(correct => <Button key={String(correct)} disabled={busy}
        aria-pressed={entry.verdict === correct} variant={entry.verdict === correct ? 'default' : 'outline'}
        onClick={() => void run({ type: 'finalJudge', playerId: entry.playerId, correct })}>{correct ? 'Верно' : 'Неверно'}</Button>)}
    </li>)}</ul>
    {(phase.step.kind === 'judge' || phase.step.kind === 'reveal') && <Button
      disabled={busy || phase.entries.some(e => e.verdict === null)} onClick={() => void run({ type: 'next' })}>
      {phase.revealed.length === phase.participants.length ? 'Показать итоги' : 'Раскрыть следующий ответ'}
    </Button>}
  </section>;
}
