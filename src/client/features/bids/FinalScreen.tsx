import { Check, Lock, X } from 'lucide-react';
import { m } from '@/i18n';
import { motion, useReducedMotion } from 'motion/react';
import type { PlayerPublic, ScreenPhaseView } from '../../../shared/game/index.ts';
import { formatClock } from '@/lib/clock';
import { formatScore, sizeByLength } from '@/lib/format';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { playerBg, playerHex } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';

type Phase = Extract<ScreenPhaseView, { kind: 'final' }>;

const fallback = (player: PlayerPublic | undefined) => player?.name ?? m.game_player_fallback();

/** Вычёркивание (Screen-Final-Strike): кто вычёркивает, отсчёт и сетка тем. */
function Strike({ phase, players }: { phase: Phase; players: readonly PlayerPublic[] }) {
  const countdown = useCountdown(phase.timer);
  const remover = players.find((p) => p.id === phase.removerId);
  return (
    <>
      <div role="status" className="flex items-center gap-3.5">
        {remover && <PlayerAvatar name={remover.name} color={remover.color} className="size-10 text-[17px] lg:size-14 lg:text-2xl" />}
        <p className="text-[26px] font-semibold lg:text-[40px]">
          {m.game_final_remover()} <span style={remover ? { color: playerHex(remover.color) } : undefined}>{fallback(remover)}</span>
        </p>
        <span className="flex-1" />
        {countdown && (
          <span role="timer" aria-label={m.game_timer_aria()} className="font-mono text-2xl font-semibold text-primary lg:text-[36px]">
            {formatClock(countdown.remainingMs)}
          </span>
        )}
      </div>
      <ul aria-label={m.game_final_themes_aria()} className="grid min-h-0 flex-1 auto-rows-fr grid-cols-4 gap-3.5">
        {phase.themes.map((theme) => (
          <li key={theme.index} className={cn(
            'flex items-center justify-center rounded-[20px] px-4 text-center text-[26px] text-balance wrap-anywhere lg:text-[40px]',
            theme.removed ? 'bg-bar text-haze line-through' : 'bg-muted font-semibold',
          )}>
            {theme.name}
            {theme.removed && <span className="sr-only"> {m.game_theme_removed_sr()}</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Плитки участников: кто уже сдал ставку или ответ (Fin-TV-Bets, Fin-TV-Answers). */
function Submitted({ phase, players, done }: { phase: Phase; players: readonly PlayerPublic[]; done: readonly string[] }) {
  return (
    <ul aria-label={m.game_final_participants()} className="flex shrink-0 gap-3">
      {phase.participants.map((id) => {
        const player = players.find((p) => p.id === id);
        const ready = done.includes(id);
        return (
          <li key={id} className={cn('flex min-w-0 flex-1 items-center gap-3 rounded-[20px] px-5 py-3.5', ready ? 'bg-muted' : 'bg-bar')}>
            {player && <PlayerAvatar name={player.name} color={player.color} className="size-10 text-[17px] lg:size-14 lg:text-2xl" />}
            <span className="min-w-0 truncate text-[22px] font-semibold lg:text-[32px]">{fallback(player)}</span>
            <span className="flex-1" />
            {ready ? (
              <span className="inline-flex items-center gap-1.5 text-lg font-semibold lg:text-[26px]">
                <Check aria-hidden="true" strokeWidth={2.6} className="size-[18px] lg:size-7" />
                {m.game_final_submitted()}
              </span>
            ) : (
              <span className="text-lg text-haze lg:text-[26px]">{m.game_final_waiting()}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Раскрытие (Screen-Final-Reveal, Screen-Final-Reveal-All): раскрытые — карточки в цвете игрока, остальные скрыты. */
function Reveal({ phase, players, answerContent }: { phase: Phase; players: readonly PlayerPublic[]; answerContent?: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <>
      <ul aria-label={m.game_answers_aria()} className="flex min-h-0 flex-1 gap-4">
        {phase.participants.map((id) => {
          const player = players.find((p) => p.id === id);
          const r = phase.revealed.find((item) => item.playerId === id);
          if (!r) {
            return (
              <li key={id} className="flex min-w-0 flex-1 flex-col items-center justify-center gap-3.5 rounded-3xl bg-muted p-6 text-center">
                {player && <PlayerAvatar name={player.name} color={player.color} className="size-16 text-[26px] lg:size-24 lg:text-[40px]" />}
                <span className="max-w-full truncate font-title text-[26px] font-bold lg:text-[40px]">{fallback(player)}</span>
                <span className="flex items-center gap-2 text-[15px] text-haze lg:text-2xl">
                  <Lock aria-hidden="true" className="size-4 lg:size-6" />
                  {m.game_final_hidden()}
                </span>
              </li>
            );
          }
          const score = player?.score ?? 0;
          const delta = r.correct ? r.stake : -r.stake;
          const Icon = r.correct ? Check : X;
          return (
            <motion.li
              key={id}
              initial={reduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className={cn('flex min-w-0 flex-1 flex-col gap-2 rounded-3xl p-6 text-ink', player ? playerBg(player.color) : 'bg-haze')}
            >
              <div className="flex items-center gap-2.5">
                {player && <PlayerAvatar name={player.name} color={player.color} inverted className="size-9 text-[15px] lg:size-14 lg:text-2xl" />}
                <span className="min-w-0 truncate font-title text-[22px] font-bold lg:text-[34px]">{fallback(player)}</span>
                <span className="flex-1" />
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-ink/14 lg:size-16">
                  <Icon role="img" aria-label={r.correct ? m.game_correct_sr() : m.game_wrong_sr()} strokeWidth={3} className="size-[30px] lg:size-11" />
                </span>
              </div>
              <span className="text-sm font-semibold lg:text-xl">{m.game_final_answer()}</span>
              <span className="text-[28px] leading-[1.2] font-semibold wrap-anywhere lg:text-[42px]">{r.answer || m.game_no_answer()}</span>
              <span className="flex-1" />
              <span className="flex items-baseline gap-2 text-[15px] font-semibold lg:text-[22px]">
                {m.game_final_stake()} <span className="font-mono text-xl lg:text-[30px]">{formatScore(r.stake)}</span>
              </span>
              <span className="font-mono text-[30px] font-semibold lg:text-[44px]">{formatScore(score - delta)} → {formatScore(score)}</span>
            </motion.li>
          );
        })}
      </ul>
      {phase.answers && (
        <div className="flex min-h-24 shrink-0 items-center gap-5 rounded-[20px] bg-muted py-3 pr-4 pl-7">
          <span className="text-[15px] text-haze lg:text-2xl">{m.game_correct_answer()}</span>
          <span className={cn('font-title font-bold wrap-break-word', sizeByLength(phase.answers.join(', '), [40, 100], ['text-[34px] lg:text-5xl', 'text-[28px] lg:text-[36px]', 'text-2xl lg:text-[32px]']))}>{phase.answers.join(', ')}</span>
          <span className="flex-1" />
          {answerContent && <div className="flex max-h-[30vh] min-w-0 max-w-[40%]">{answerContent}</div>}
        </div>
      )}
    </>
  );
}

/**
 * Финал на общем экране: карточка шага (вычёркивание, тема и ставки, вопрос и ответы, раскрытие).
 * `question` и `answerContent` — контент с медиа, собранный экраном.
 */
export function FinalScreen({ phase, players, question, answerContent }: {
  phase: Phase; players: readonly PlayerPublic[]; question?: React.ReactNode; answerContent?: React.ReactNode;
}) {
  const step = phase.step.kind;
  const countdown = useCountdown(phase.timer);
  return (
    <section className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[32px] bg-stage">
      {countdown && (
        <div aria-hidden="true" className="absolute inset-x-0 top-0 z-10 h-2.5 bg-muted">
          <div className="h-full bg-primary" style={{ width: `${countdown.fraction * 100}%` }} />
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-8 lg:p-12">
        {step === 'remove' && <Strike phase={phase} players={players} />}
        {step === 'stake' && (
          <>
            <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
              <span className="font-title text-base font-medium tracking-[0.16em] text-haze uppercase lg:text-2xl">{m.game_final_theme()}</span>
              <h2 className="font-title text-[clamp(3rem,13vh,9rem)] leading-none font-bold text-balance wrap-anywhere">{phase.themeName}</h2>
              <p role="status" className="text-[22px] text-haze lg:text-[32px]">{m.game_final_staking()}</p>
            </div>
            <Submitted phase={phase} players={players} done={phase.submitted.stakes} />
          </>
        )}
        {(step === 'answer' || step === 'judge') && (
          <>
            <div className="flex min-h-0 flex-1 gap-7">{question}</div>
            {step === 'answer'
              ? <Submitted phase={phase} players={players} done={phase.submitted.answers} />
              : <p role="status" className="shrink-0 text-center text-[28px] font-semibold text-haze lg:text-[40px]">{m.game_judging()}</p>}
          </>
        )}
        {step === 'reveal' && <Reveal phase={phase} players={players} answerContent={answerContent} />}
      </div>
    </section>
  );
}
