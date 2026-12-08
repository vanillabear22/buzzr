import { useState } from 'react';
import { FINAL_ANSWER_MAX_LENGTH, type PlayerPhaseView, type PlayerPublic } from '../../../shared/game/index.ts';
import type { PlayerIntent } from '../../../shared/protocol/index.ts';
import { FinalStatus } from '@/features/bids/FinalStatus';
import { RemoveThemeButtons, StakeField } from '@/features/bids/FinalControls';
import { FinalThemes } from '@/features/bids/FinalThemes';
import { SpecialControls } from '@/features/bids/SpecialControls';
import { specialStatus } from '@/features/bids/status';
import { TimerBar } from '@/features/buzzer/TimerBar';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { call } from '@/lib/socket';
import { describeError } from '@/lib/ack';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';

export function StageActions({ phase, players }: {
  phase: Extract<PlayerPhaseView, { kind: 'question' | 'final' }>; players: PlayerPublic[];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState(phase.kind === 'final' ? phase.me.answer ?? '' : '');
  const countdown = useCountdown(phase.timer);
  const send = async (intent: PlayerIntent) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await call('player:action', intent); }
    catch (e) { setError(describeError(e)); }
    finally { setBusy(false); }
  };
  return <div className="grid content-start gap-4 overflow-auto">
    {error && <p role="alert">{error}</p>}
    {phase.kind === 'question' ? <>
      <p role="status">{specialStatus(phase, players)}</p>
      <SpecialControls controls={phase.controls} players={players} busy={busy} send={intent => void send(intent)} />
    </> : <>
      {!phase.me.participant && <p role="status" className="rounded-xl bg-stage p-4 text-lg font-semibold">
        Вы не участвуете в финале: счёт не больше нуля</p>}
      <FinalStatus phase={phase} players={players} skipRemover={phase.myTurn} />
      {phase.timer && <TimerBar countdown={countdown} />}
      {phase.step.kind === 'remove' && (phase.myTurn
        ? <>
          <h2 className="text-xl font-semibold">Ваш ход: вычеркните тему</h2>
          <RemoveThemeButtons themes={phase.themes} busy={busy} size="phone"
            onRemove={themeIndex => void send({ type: 'removeTheme', themeIndex })} />
        </>
        : <FinalThemes themes={phase.themes} size="compact" />)}
      {phase.texts.map((t, i) => <p key={i}>{t}</p>)}
      {phase.answers && <p className="rounded-xl border-2 border-paper/40 p-3 text-lg font-semibold">
        <span className="block text-sm font-normal text-haze">Правильный ответ</span>{phase.answers.join(', ')}</p>}
      {phase.me.participant && phase.step.kind === 'stake' && <StakeField key={phase.me.maxStake} max={phase.me.maxStake}
        initial={phase.me.stake} busy={busy} submit={amount => void send({ type: 'finalStake', amount })} />}
      {phase.me.stake !== null && <p>Ваша ставка: {phase.me.stake}</p>}
      {phase.me.participant && phase.step.kind === 'answer' && <form className="grid gap-2"
        onSubmit={event => { event.preventDefault(); void send({ type: 'finalAnswer', text: answer }); }}>
        <label className="grid gap-2 text-lg font-semibold">Ваш ответ<Input className="h-14 border-2 border-paper/60 bg-stage text-lg md:text-lg" value={answer} maxLength={FINAL_ANSWER_MAX_LENGTH} onChange={event => setAnswer(event.target.value)} /></label>
        <Button size="lg" className="h-14 text-lg" disabled={busy}>Отправить ответ</Button></form>}
      {phase.me.answer !== null && <p>Ваш принятый ответ: {phase.me.answer || 'Нет ответа'}</p>}
    </>}
  </div>;
}
