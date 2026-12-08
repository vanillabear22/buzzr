import { m } from '@/i18n';
import { useState } from 'react';
import { FINAL_ANSWER_MAX_LENGTH, type PlayerPhaseView, type PlayerPublic } from '../../../shared/game/index.ts';
import type { PlayerIntent } from '../../../shared/protocol/index.ts';
import { FinalStatus } from '@/features/bids/FinalStatus';
import { RemoveThemeButtons, StakeField } from '@/features/bids/FinalControls';
import { FinalThemes } from '@/features/bids/FinalThemes';
import { SpecialControls } from '@/features/bids/SpecialControls';
import { specialStatus } from '@/features/bids/status';
import { formatScore } from '@/lib/format';
import { TimerBar } from '@/features/buzzer/TimerBar';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { call } from '@/lib/socket';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';

export function StageActions({ phase, players }: {
  phase: Extract<PlayerPhaseView, { kind: 'question' | 'final' }>; players: PlayerPublic[];
}) {
  const { run, busy, error } = useAsyncAction();
  const [answer, setAnswer] = useState(phase.kind === 'final' ? phase.me.answer ?? '' : '');
  const countdown = useCountdown(phase.timer);
  const send = (intent: PlayerIntent) => run(() => call('player:action', intent));
  return <div className="grid content-start gap-4 overflow-auto">
    {error && <p role="alert">{error}</p>}
    {phase.kind === 'question' ? <>
      <p role="status">{specialStatus(phase, players)}</p>
      <SpecialControls controls={phase.controls} players={players} busy={busy} send={intent => void send(intent)} />
    </> : <>
      {!phase.me.participant && <p role="status" className="rounded-xl bg-stage p-4 text-lg font-semibold">
        {m.play_not_in_final()}</p>}
      <FinalStatus phase={phase} players={players} skipRemover={phase.myTurn} />
      {phase.timer && <TimerBar countdown={countdown} />}
      {phase.step.kind === 'remove' && (phase.myTurn
        ? <>
          <h2 className="text-xl font-semibold">{m.play_remove_theme_turn()}</h2>
          <RemoveThemeButtons themes={phase.themes} busy={busy} size="phone"
            onRemove={themeIndex => void send({ type: 'removeTheme', themeIndex })} />
        </>
        : <FinalThemes themes={phase.themes} size="compact" />)}
      {phase.texts.map((t, i) => <p key={i}>{t}</p>)}
      {phase.answers && <p className="rounded-xl border-2 border-paper/40 p-3 text-lg font-semibold">
        <span className="block text-sm font-normal text-haze">{m.play_correct_answer()}</span>{phase.answers.join(', ')}</p>}
      {phase.me.participant && phase.step.kind === 'stake' && <StakeField key={phase.me.maxStake} max={phase.me.maxStake}
        initial={phase.me.stake} busy={busy} submit={amount => void send({ type: 'finalStake', amount })} />}
      {phase.me.stake !== null && <p>{m.play_your_stake({ stake: formatScore(phase.me.stake) })}</p>}
      {phase.me.participant && phase.step.kind === 'answer' && <form className="grid gap-2"
        onSubmit={event => { event.preventDefault(); void send({ type: 'finalAnswer', text: answer }); }}>
        <label className="grid gap-2 text-lg font-semibold">{m.play_your_answer()}<Input className="h-14 border-2 border-paper/60 bg-stage text-lg md:text-lg" value={answer} maxLength={FINAL_ANSWER_MAX_LENGTH} onChange={event => setAnswer(event.target.value)} /></label>
        <Button size="lg" className="h-14 text-lg" disabled={busy}>{m.play_send_answer()}</Button></form>}
      {phase.me.answer !== null && <p>{m.play_accepted_answer({ answer: phase.me.answer || m.play_no_answer() })}</p>}
    </>}
  </div>;
}
