import type { PlayerPublic, ScreenPhaseView } from '../../../shared/game/index.ts';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';

type Phase = Extract<ScreenPhaseView, { kind: 'final' }>;
type Status = Pick<Phase, 'step' | 'themeName' | 'removerId' | 'submitted' | 'participants' | 'revealed'>;

export function PlayerName({ player, className }: { player: PlayerPublic | undefined; className?: string }) {
  if (!player) return <span>игрок</span>;
  return <span className={cn('font-semibold', playerText(player.color), className)}>{player.name}</span>;
}

/**
 * Короткий статус финала для пульта, телефона и зрителя: тема, кто вычёркивает, сколько сдали, итоги раскрытых.
 * Темы выводятся отдельно (`FinalThemes` или кнопки), здесь их нет.
 */
export function FinalStatus({ phase, players, host = false, skipRemover = false }: {
  phase: Status; players: readonly PlayerPublic[]; host?: boolean; skipRemover?: boolean;
}) {
  const find = (id: string | null) => players.find((player) => player.id === id);
  const { step } = phase;
  return (
    <section className="grid gap-2" aria-live="polite">
      {host && <h2 className="text-base font-semibold">{phase.themeName ? `Финал · ${phase.themeName}` : 'Финал'}</h2>}
      {!host && phase.themeName && <p className="text-haze">Тема: <span className="text-paper">{phase.themeName}</span></p>}
      {step.kind === 'remove' && !skipRemover && <p>Тему вычёркивает <PlayerName player={find(phase.removerId)} /></p>}
      {step.kind === 'stake' && <p>Ставки приняты у {phase.submitted.stakes.length} из {phase.participants.length}</p>}
      {step.kind === 'answer' && <p>Ответили {phase.submitted.answers.length} из {phase.participants.length}</p>}
      {step.kind === 'judge' && <p>{host ? 'Проверьте ответы' : 'Ведущий проверяет ответы'}</p>}
      {phase.revealed.length > 0 && (
        <ul className="grid gap-1">
          {phase.revealed.map((r) => (
            <li key={r.playerId}>
              <PlayerName player={find(r.playerId)} /> · {r.answer || 'Нет ответа'} · {r.correct ? '+' : '−'}{r.stake}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
