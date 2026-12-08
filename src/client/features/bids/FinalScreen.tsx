import { m } from '@/i18n';
import { motion, useReducedMotion } from 'motion/react';
import type { PlayerPublic, ScreenPhaseView } from '../../../shared/game/index.ts';
import { formatScore } from '@/lib/format';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { PlayerDot } from '@/ui/player-dot';
import { FinalThemes } from './FinalThemes';
import { stakeDelta } from './status.ts';

type Phase = Extract<ScreenPhaseView, { kind: 'final' }>;

function Participants({ phase, players, done, label }: {
  phase: Phase; players: readonly PlayerPublic[]; done: readonly string[]; label: string;
}) {
  return (
    <div className="grid gap-3">
      <p className="text-3xl text-haze lg:text-4xl">{m.game_final_progress({ label, done: done.length, total: phase.participants.length })}</p>
      <ul className="flex flex-wrap justify-center gap-3">
        {phase.participants.map((id) => {
          const player = players.find((p) => p.id === id);
          const ready = done.includes(id);
          return (
            <li key={id} className={cn('flex items-center gap-3 rounded-2xl bg-ink/60 px-4 py-2 text-2xl lg:text-4xl', ready ? 'text-paper' : 'text-haze')}>
              {player ? <PlayerDot decorative color={player.color} className="size-4 lg:size-5" /> : <span aria-hidden="true" className="size-4 shrink-0 rounded-full bg-haze lg:size-5" />}
              <span>{player?.name}</span>
              <span aria-label={ready ? m.game_ready() : m.game_not_ready()}>{ready ? '✓' : '…'}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Финал на общем экране: заголовок, карточки тем, статус шага и раскрытые ответы с вердиктом и изменением счёта. */
export function FinalScreen({ phase, players, children }: {
  phase: Phase; players: readonly PlayerPublic[]; children?: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const remover = players.find((p) => p.id === phase.removerId);
  const { step } = phase;
  return (
    <div className="flex w-full flex-col items-center gap-6 text-center">
      <h1 className="font-title text-[clamp(2.25rem,6vw,6.5rem)] leading-tight font-black">{m.game_final_title()}</h1>

      {step.kind === 'remove' ? (
        <>
          <FinalThemes themes={phase.themes} />
          <p role="status" className="text-3xl lg:text-5xl">
            {m.game_final_remover()} <span className={cn('font-title font-bold', remover && playerText(remover.color))}>{remover?.name ?? m.game_player_fallback_lower()}</span>
          </p>
        </>
      ) : (
        phase.themeName && (
          <p className="max-w-6xl rounded-2xl bg-ink/60 px-6 py-3 font-title text-[clamp(1.5rem,3vw,3.5rem)] leading-tight font-semibold text-balance wrap-anywhere">
            {phase.themeName}
          </p>
        )
      )}

      {children}

      {step.kind === 'stake' && <Participants phase={phase} players={players} done={phase.submitted.stakes} label={m.game_final_stakes_done()} />}
      {step.kind === 'answer' && <Participants phase={phase} players={players} done={phase.submitted.answers} label={m.game_final_answered()} />}
      {step.kind === 'judge' && <p role="status" className="text-3xl text-haze lg:text-4xl">{m.game_judging()}</p>}

      {phase.revealed.length > 0 && (
        <ul aria-label={m.game_answers_aria()} className="grid w-full max-w-6xl gap-3 text-left lg:gap-4">
          {phase.revealed.map((r) => {
            const player = players.find((p) => p.id === r.playerId);
            return (
              <motion.li
                key={r.playerId}
                initial={reduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="grid gap-2 rounded-2xl bg-ink/60 p-4 lg:p-6"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-6">
                  <span className={cn('font-title text-3xl font-bold wrap-anywhere lg:text-5xl', player && playerText(player.color))}>
                    {player?.name ?? m.game_player_fallback()}
                  </span>
                  <span className={cn('font-title text-3xl font-bold lg:text-5xl', r.correct ? 'text-paper' : 'text-destructive')}>
                    <span aria-hidden="true">{r.correct ? '✓' : '✗'} </span>
                    <span className="sr-only">{`${r.correct ? m.game_correct_sr() : m.game_wrong_sr()} `}</span>
                    {stakeDelta(r.correct, r.stake)}
                  </span>
                </div>
                <p className="text-[clamp(2rem,3.5vw,4rem)] leading-tight font-semibold wrap-anywhere">{r.answer || m.game_no_answer()}</p>
                <p className="text-2xl text-haze lg:text-3xl">{m.game_stake_amount({ amount: formatScore(r.stake) })}</p>
              </motion.li>
            );
          })}
        </ul>
      )}

      {phase.answers && phase.answers.length > 0 && (
        <p className="rounded-2xl border-2 border-paper/40 px-6 py-3 text-[clamp(2rem,3.5vw,4rem)] font-semibold wrap-anywhere">
          <span className="block text-2xl font-normal text-haze lg:text-3xl">{m.game_correct_answer()}</span>
          {phase.answers.join(', ')}
        </p>
      )}
    </div>
  );
}
