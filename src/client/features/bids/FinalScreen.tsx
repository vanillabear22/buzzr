import { Check, Lock, X } from 'lucide-react';
import { m } from '@/i18n';
import { motion, useReducedMotion } from 'motion/react';
import type { PlayerPublic, ScreenPhaseView } from '../../../shared/game/index.ts';
import { formatClock } from '@/lib/clock';
import { formatScore } from '@/lib/format';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { playerBg, playerHex } from '@/lib/player-colors';
import { gridColumns } from '@/lib/ranking';
import { cn } from '@/lib/utils';
import { FitBox } from '@/ui/fit-box';
import { PlayerAvatar } from '@/ui/player-avatar';

type Phase = Extract<ScreenPhaseView, { kind: 'final' }>;

const columns = (count: number) => ({ gridTemplateColumns: `repeat(${gridColumns(count)}, minmax(0, 1fr))` });

const fallback = (player: PlayerPublic | undefined) => player?.name ?? m.game_player_fallback();

/** Вычёркивание (Screen-Final-Strike): кто вычёркивает, отсчёт и сетка тем. */
function Strike({ phase, players }: { phase: Phase; players: readonly PlayerPublic[] }) {
  const countdown = useCountdown(phase.timer);
  const remover = players.find((p) => p.id === phase.removerId);
  return (
    <>
      <div role="status" className="flex items-center gap-3.5">
        {remover && <PlayerAvatar name={remover.name} color={remover.color} className="size-14 text-[length:calc(var(--u)*24)]" />}
        <p className="font-semibold text-[length:calc(var(--u)*40)]">
          {m.game_final_remover()} <span style={remover ? { color: playerHex(remover.color) } : undefined}>{fallback(remover)}</span>
        </p>
        <span className="flex-1" />
        {countdown && (
          <span role="timer" aria-label={m.game_timer_aria()} className="font-mono font-semibold text-primary text-[length:calc(var(--u)*36)]">
            {formatClock(countdown.remainingMs)}
          </span>
        )}
      </div>
      <ul aria-label={m.game_final_themes_aria()} style={columns(phase.themes.length)} className="grid min-h-0 flex-1 auto-rows-[minmax(0,1fr)] gap-3.5">
        {phase.themes.map((theme) => (
          <li key={theme.index} className={cn(
            'flex min-w-0 rounded-[calc(var(--u)*20)] p-4 text-center leading-tight',
            theme.removed ? 'bg-bar text-haze line-through' : 'bg-muted font-semibold',
          )}>
            <FitBox maxHeight={0.25} maxWidth={0.13} className="flex-1">{theme.name}</FitBox>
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
    <ul aria-label={m.game_final_participants()} style={columns(phase.participants.length)} className="grid shrink-0 gap-3">
      {phase.participants.map((id) => {
        const player = players.find((p) => p.id === id);
        const ready = done.includes(id);
        return (
          <li key={id} className={cn('flex min-w-0 items-center gap-3 rounded-[calc(var(--u)*20)] px-5 py-3.5', ready ? 'bg-muted' : 'bg-bar')}>
            {player && <PlayerAvatar name={player.name} color={player.color} className="size-14 text-[length:calc(var(--u)*24)]" />}
            <div className="flex h-14 min-w-0 flex-1 leading-[1.1] font-semibold">
              <FitBox maxHeight={0.57} maxWidth={0.2} className="flex-1">{fallback(player)}</FitBox>
            </div>
            {ready ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[length:calc(var(--u)*26)]">
                <Check aria-hidden="true" strokeWidth={2.6} className="size-7" />
                {m.game_final_submitted()}
              </span>
            ) : (
              <span className="text-haze text-[length:calc(var(--u)*26)]">{m.game_final_waiting()}</span>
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
  // два ряда низких карточек
  const crowded = phase.participants.length > 5;
  return (
    <>
      <ul aria-label={m.game_answers_aria()} style={columns(phase.participants.length)} className="grid min-h-0 flex-1 auto-rows-[minmax(0,1fr)] gap-4">
        {phase.participants.map((id) => {
          const player = players.find((p) => p.id === id);
          const r = phase.revealed.find((item) => item.playerId === id);
          if (!r) {
            return (
              <li key={id} className={cn('flex min-w-0 flex-col items-center justify-center rounded-3xl bg-muted text-center', crowded ? 'gap-1.5 p-3' : 'gap-3.5 p-6')}>
                {player && <PlayerAvatar name={player.name} color={player.color} className={crowded ? 'size-14 text-[length:calc(var(--u)*24)]' : 'size-24 text-[length:calc(var(--u)*40)]'} />}
                <div className={cn('flex w-full font-title leading-[1.1] font-bold', crowded ? 'h-10' : 'h-20')}>
                  <FitBox maxHeight={crowded ? 0.8 : 0.5} maxWidth={0.16} className="flex-1">{fallback(player)}</FitBox>
                </div>
                <span className="flex items-center gap-2 text-haze text-[length:calc(var(--u)*24)]">
                  <Lock aria-hidden="true" className="size-6" />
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
              className={cn('flex min-w-0 flex-col rounded-3xl text-ink [container-type:inline-size]', crowded ? 'gap-1 px-5 py-3' : 'gap-2 p-6', player ? playerBg(player.color) : 'bg-haze')}
            >
              <div className="flex items-center gap-2.5">
                {player && <PlayerAvatar name={player.name} color={player.color} inverted className={crowded ? 'size-10 text-[length:calc(var(--u)*18)]' : 'size-14 text-[length:calc(var(--u)*24)]'} />}
                <div className={cn('flex min-w-0 flex-1 font-title leading-[1.1] font-bold', crowded ? 'h-10' : 'h-14')}>
                  <FitBox maxHeight={0.6} maxWidth={0.16} className="flex-1">{fallback(player)}</FitBox>
                </div>
                <span className={cn('flex shrink-0 items-center justify-center rounded-full bg-ink/14', crowded ? 'size-10' : 'size-16')}>
                  <Icon role="img" aria-label={r.correct ? m.game_correct_sr() : m.game_wrong_sr()} strokeWidth={3} className={crowded ? 'size-7' : 'size-11'} />
                </span>
              </div>
              <span className={crowded ? 'sr-only' : 'font-semibold text-[length:calc(var(--u)*20)]'}>{m.game_final_answer()}</span>
              <FitBox maxHeight={0.45} maxWidth={0.14} className="flex-1 justify-start leading-[1.2] font-semibold">{r.answer || m.game_no_answer()}</FitBox>
              <div className={cn('flex shrink-0', crowded ? 'items-baseline justify-between' : 'flex-col gap-2')}>
                <span className={cn('flex items-baseline gap-2 font-semibold', crowded ? 'text-[length:min(calc(var(--u)*18),4.5cqw)]' : 'text-[length:min(calc(var(--u)*22),9cqw)]')}>
                  {m.game_final_stake()} <span className={cn('font-mono', crowded ? 'text-[1em]' : 'text-[length:min(calc(var(--u)*30),11cqw)]')}>{formatScore(r.stake)}</span>
                </span>
                <span className={cn('font-mono font-semibold whitespace-nowrap', crowded ? 'text-[length:min(calc(var(--u)*20),5cqw)]' : 'text-[length:min(calc(var(--u)*44),9cqw)]')}>{formatScore(score - delta)} → {formatScore(score)}</span>
              </div>
            </motion.li>
          );
        })}
      </ul>
      {phase.answers && (
        <div className="flex h-32 shrink-0 items-center gap-5 has-[img,video,p,[role=img]]:h-[calc(var(--u)*240)] rounded-[calc(var(--u)*20)] bg-muted py-3 pr-4 pl-7">
          <span className="text-haze text-[length:calc(var(--u)*24)]">{m.game_correct_answer()}</span>
          <FitBox maxHeight={0.45} maxWidth={0.08} className="h-full flex-1 font-title leading-[1.1] font-bold">{phase.answers.join(', ')}</FitBox>
          {answerContent && <div className="hidden h-full w-[45%] shrink-0 has-[img,video,p,[role=img]]:flex">{answerContent}</div>}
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
    <section className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[calc(var(--u)*32)] bg-stage">
      {countdown && (
        <div aria-hidden="true" className="absolute inset-x-0 top-0 z-10 h-2.5 bg-muted">
          <div className="h-full bg-primary" style={{ width: `${countdown.fraction * 100}%` }} />
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-6 p-12">
        {step === 'remove' && <Strike phase={phase} players={players} />}
        {step === 'stake' && (
          <>
            <FitBox maxHeight={0.3} maxWidth={0.09} className="flex-1 items-center gap-[0.25em] text-center">
              <span className="font-title note-20 font-medium tracking-[0.16em] text-haze uppercase">{m.game_final_theme()}</span>
              <h2 className="font-title leading-none font-bold text-balance">{phase.themeName}</h2>
              <p role="status" className="note-25 text-haze">{m.game_final_staking()}</p>
            </FitBox>
            <Submitted phase={phase} players={players} done={phase.submitted.stakes} />
          </>
        )}
        {(step === 'answer' || step === 'judge') && (
          <>
            <div className="flex min-h-0 flex-1 gap-7">{question}</div>
            {step === 'answer'
              ? <Submitted phase={phase} players={players} done={phase.submitted.answers} />
              : <p role="status" className="shrink-0 text-center font-semibold text-haze text-[length:calc(var(--u)*40)]">{m.game_judging()}</p>}
          </>
        )}
        {step === 'reveal' && <Reveal phase={phase} players={players} answerContent={answerContent} />}
      </div>
    </section>
  );
}
