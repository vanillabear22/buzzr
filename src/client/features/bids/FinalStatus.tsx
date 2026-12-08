import type { PlayerPublic, ScreenPhaseView } from '../../../shared/game/index.ts';

type Phase = Extract<ScreenPhaseView, { kind: 'final' }>;
type Status = Pick<Phase, 'step' | 'themeName' | 'themes' | 'removerId' | 'submitted' | 'participants' | 'revealed'>;

export function FinalStatus({ phase, players }: { phase: Status; players: readonly PlayerPublic[] }) {
  const name = (id: string | null) => players.find(player => player.id === id)?.name;
  return <section className="grid gap-2" aria-live="polite">
    <h2 className="font-bold">{phase.themeName ? `Финал · ${phase.themeName}` : 'Финал'}</h2>
    {phase.step.kind === 'remove' && <>
      <p>Тему вычёркивает {name(phase.removerId)}</p>
      <ul>{phase.themes.map(t => <li key={t.index} className={t.removed ? 'line-through opacity-60' : ''}>{t.name}</li>)}</ul>
    </>}
    {phase.step.kind === 'stake' && <p>Ставки приняты у {phase.submitted.stakes.length} из {phase.participants.length}</p>}
    {phase.step.kind === 'answer' && <p>Ответили {phase.submitted.answers.length} из {phase.participants.length}</p>}
    {phase.step.kind === 'judge' && <p>Ведущий проверяет ответы</p>}
    {phase.revealed.map(r => <p key={r.playerId}>{name(r.playerId)} · {r.answer || 'Нет ответа'} · {r.correct ? '+' : '−'}{r.stake}</p>)}
  </section>;
}
