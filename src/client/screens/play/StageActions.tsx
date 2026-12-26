import { Check, Clock, X } from 'lucide-react';
import type { PlayerPhaseView, PlayerView } from '../../../shared/game/index.ts';
import type { PlayerIntent } from '../../../shared/protocol/index.ts';
import { SecretStake } from '@/features/bids/StakeForm';
import { TimerBar } from '@/features/buzzer/TimerBar';
import { AnswerForm } from '@/features/question/AnswerForm';
import { m } from '@/i18n';
import { formatClock } from '@/lib/clock';
import { formatDelta, formatScore } from '@/lib/format';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { playerText } from '@/lib/player-colors';
import { call } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { HostGoneNote } from '@/features/lobby/HostGone';
import { PlayerAvatar } from '@/ui/player-avatar';

type Final = Extract<PlayerPhaseView, { kind: 'final' }>;
type Send = (intent: PlayerIntent) => void;

const title = 'font-title font-bold leading-[1.1] wrap-anywhere';

function Countdown({ phase }: { phase: Final }) {
  const countdown = useCountdown(phase.timer);
  if (!countdown) return null;
  return (
    <div className="flex w-full items-center gap-3">
      <div className="flex-1"><TimerBar countdown={countdown} /></div>
      <span className="font-mono text-[15px] font-semibold">{formatClock(countdown.remainingMs)}</span>
    </div>
  );
}

/** Тёмная карточка снизу: подписи слева, значения справа. */
function Info({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <dl className="flex shrink-0 flex-col gap-2.5 rounded-[28px] bg-ink px-[22px] py-[18px] text-paper">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-2.5">
          <dt className="w-[84px] shrink-0 text-[13px] text-haze">{label}</dt>
          <dd className="min-w-0 text-[17px] font-semibold wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function stepLabel(step: Final['step']['kind']): string {
  return {
    remove: () => m.common_final_striking().toLowerCase(),
    stake: m.play_final_step_stake,
    answer: m.play_final_step_answer,
    judge: () => m.common_checking().toLowerCase(),
    reveal: m.play_final_step_reveal,
  }[step]();
}

/** Вычёркивание (Fin-Phone-Strike-Me, Fin-Phone-Strike-Other). */
function Strike({ phase, view, color, busy, send }: { phase: Final; view: PlayerView; color: number; busy: boolean; send: Send }) {
  if (phase.myTurn) {
    return (
      <>
        <div className="flex flex-col gap-2.5 px-1.5 pt-1">
          <h1 className={cn(title, 'text-[30px]')}>{m.play_remove_theme_turn()}</h1>
          <Countdown phase={phase} />
        </div>
        <ul aria-label={m.common_final_themes()} className="flex flex-1 flex-col justify-end gap-2">
          {phase.themes.map((theme) => (
            <li key={theme.index}>
              {theme.removed ? (
                <p className="flex h-[52px] items-center rounded-[20px] bg-ink/8 px-[18px] text-[17px] text-ink/75 line-through">
                  {theme.name}
                  <span className="sr-only"> {m.game_theme_removed_sr()}</span>
                </p>
              ) : (
                <button type="button" disabled={busy} aria-label={m.game_final_remove_theme({ name: theme.name })}
                  onClick={() => send({ type: 'removeTheme', themeIndex: theme.index })}
                  className={cn('flex min-h-[52px] w-full items-center gap-3 rounded-[20px] bg-ink px-[18px] py-2 text-left text-[17px] font-semibold outline-none focus-visible:ring-4 focus-visible:ring-ink/40', playerText(color))}>
                  <span className="min-w-0 wrap-anywhere">{theme.name}</span>
                  <span className="flex-1" />
                  <X aria-hidden="true" strokeWidth={2.4} className="size-[18px] shrink-0" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </>
    );
  }
  const remover = view.players.find((p) => p.id === phase.removerId);
  return (
    <>
      <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        {remover && <PlayerAvatar name={remover.name} color={remover.color} className="size-[120px] text-[52px]" />}
        <p className={cn(title, 'text-[30px]')}>{m.play_final_remover({ name: remover?.name ?? m.common_role_player() })}</p>
        <div className="w-[220px]"><Countdown phase={phase} /></div>
      </div>
      <ul aria-label={m.common_final_themes()} className="flex shrink-0 flex-wrap justify-center gap-2">
        {phase.themes.map((theme) => (
          <li key={theme.index} className={cn('rounded-full px-3 py-1.5 text-sm', theme.removed ? 'bg-ink/8 text-ink/75 line-through' : 'bg-ink/14 font-semibold')}>
            {theme.name}
            {theme.removed && <span className="sr-only"> {m.game_theme_removed_sr()}</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Проверка и раскрытие в финале и в ставке всех (Fin-Phone-Check, Fin-Phone-Reveal): свой итог после своего раскрытия. */
export function StakeResult({ stake, answer, correct, answers, me }: {
  stake: number; answer: string | null;
  /** `null` — ещё не раскрыт. */
  correct: boolean | null;
  /** Правильные ответы; `null` — ещё не показаны. */
  answers: readonly string[] | null;
  me: PlayerView['me'];
}) {
  const rows: [string, string][] = [
    [m.common_your_stake(), formatScore(stake)],
    [m.common_your_answer(), answer || m.common_no_answer()],
  ];
  if (correct === null) {
    return (
      <>
        <div role="status" className="flex flex-1 flex-col justify-center gap-3.5 px-1.5">
          <span className="flex size-16 items-center justify-center rounded-full bg-ink/12">
            <Clock aria-hidden="true" strokeWidth={1.8} className="size-8" />
          </span>
          <h1 className={cn(title, 'text-[44px]')}>{m.common_checking()}</h1>
          <p className="text-lg leading-[1.4]">{m.play_checking_hint()}</p>
        </div>
        <Info rows={rows} />
      </>
    );
  }
  const delta = correct ? stake : -stake;
  const Icon = correct ? Check : X;
  const verdict = correct ? m.common_correct() : m.common_wrong();
  return (
    <>
      <div role="status" aria-label={`${verdict}, ${formatDelta(delta)}`} className="flex flex-1 flex-col items-center justify-center gap-3">
        <span aria-hidden="true" className={cn('flex size-[72px] items-center justify-center rounded-full bg-ink', playerText(me.color))}>
          <Icon strokeWidth={2.6} className="size-9" />
        </span>
        <p aria-hidden="true" className="font-title text-[clamp(3.5rem,24vw,6rem)] leading-none font-bold">{formatDelta(delta)}</p>
        <p aria-hidden="true" className="font-mono text-[22px] font-semibold">{formatScore(me.score - delta)} → {formatScore(me.score)}</p>
      </div>
      <Info rows={[...rows, [m.play_info_correct(), answers?.join(', ') ?? m.play_correct_later()]]} />
    </>
  );
}

/** Финал на телефоне (Fin-Phone-*): одно действие шага крупно, своё — только своё. */
export function StageActions({ phase, view }: { phase: Final; view: PlayerView }) {
  const { run, busy, error } = useAsyncAction();
  const send: Send = (intent) => void run(() => call('player:action', intent));
  const step = phase.step.kind;
  const names = phase.participants.map((id) => view.players.find((p) => p.id === id)?.name ?? m.common_role_player()).join(', ');
  return (
    <>
      {error && <p role="alert" className="px-1.5 font-semibold">{error}</p>}
      {!phase.me.participant ? (
        <>
          <div role="status" className="flex flex-1 flex-col justify-center gap-3.5 px-1.5">
            <h1 className={cn(title, 'text-[34px]')}>{m.play_not_in_final()}</h1>
            <p className="text-lg leading-[1.4]">{m.play_not_in_final_hint()}</p>
          </div>
          <Info rows={[[m.play_final_now(), stepLabel(step)], [m.common_participants(), names]]} />
        </>
      ) : step === 'remove' ? (
        <>
          {!view.hostConnected && <HostGoneNote />}
          <Strike phase={phase} view={view} color={view.me.color} busy={busy || !view.hostConnected} send={send} />
        </>
      ) : step === 'stake' ? (
        <SecretStake kicker={m.common_final_theme()} themeName={phase.themeName ?? ''} stake={phase.me.stake} min={1} max={Math.max(1, phase.me.maxStake)}
          color={view.me.color} busy={busy} countdown={<Countdown phase={phase} />} onStake={(amount) => send({ type: 'groupStake', amount })} />
      ) : step === 'answer' ? (
        <AnswerForm heading={`${phase.themeName} · ${m.common_stake_value({ stake: formatScore(phase.me.stake ?? 0) })}`} texts={phase.texts}
          options={phase.options} answer={phase.me.answer} answerText={phase.me.answerText} color={view.me.color} busy={busy}
          countdown={<Countdown phase={phase} />} onSubmit={(text) => send({ type: 'groupAnswer', text })} />
      ) : (
        <StakeResult stake={phase.me.stake ?? 0} answer={phase.me.answerText} answers={phase.answers} me={view.me}
          correct={phase.revealed.find((r) => r.playerId === view.me.id)?.correct ?? null} />
      )}
    </>
  );
}
