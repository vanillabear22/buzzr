import { m } from '@/i18n';
import type { PlayerPublic, ScreenPhaseView } from '../../../shared/game/index.ts';
import { PlayerName } from '@/ui/player-dot';
import { stakeDelta } from './status.ts';

type Phase = Extract<ScreenPhaseView, { kind: 'final' }>;
type Status = Pick<Phase, 'step' | 'themeName' | 'removerId' | 'submitted' | 'participants' | 'revealed'>;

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
      {host && <h2 className="text-base font-semibold">{phase.themeName ? m.game_final_title_theme({ theme: phase.themeName }) : m.game_final_title()}</h2>}
      {!host && phase.themeName && <p className="text-haze">{m.game_theme_label()} <span className="text-paper">{phase.themeName}</span></p>}
      {step.kind === 'remove' && !skipRemover && <p>{m.game_final_remover()} <PlayerName player={find(phase.removerId)} /></p>}
      {step.kind === 'stake' && <p>{m.game_final_stakes_count({ done: phase.submitted.stakes.length, total: phase.participants.length })}</p>}
      {step.kind === 'answer' && <p>{m.game_final_answers_count({ done: phase.submitted.answers.length, total: phase.participants.length })}</p>}
      {step.kind === 'judge' && <p>{host ? m.game_judge_host() : m.game_judging()}</p>}
      {phase.revealed.length > 0 && (
        <ul className="grid gap-1">
          {phase.revealed.map((r) => (
            <li key={r.playerId}>
              <PlayerName player={find(r.playerId)} /> · {r.answer || m.game_no_answer()} · {stakeDelta(r.correct, r.stake)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
