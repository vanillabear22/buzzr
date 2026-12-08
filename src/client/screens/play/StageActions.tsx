import { useState } from 'react';
import { FINAL_ANSWER_MAX_LENGTH, type PlayerPhaseView, type PlayerPublic } from '../../../shared/game/index.ts';
import type { PlayerIntent } from '../../../shared/protocol/index.ts';
import { FinalStatus } from '@/features/bids/FinalStatus';
import { AmountForm, SpecialControls } from '@/features/bids/SpecialControls';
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
      <FinalStatus phase={phase} players={players} />
      {phase.timer && <TimerBar countdown={countdown} />}
      {phase.texts.map((t, i) => <p key={i}>{t}</p>)}
      {phase.answers && <p>Правильный ответ: {phase.answers.join(', ')}</p>}
      {phase.myTurn && phase.themes.filter(t => !t.removed).map(t => <Button key={t.index} disabled={busy}
        onClick={() => void send({ type: 'removeTheme', themeIndex: t.index })}>Вычеркнуть «{t.name}»</Button>)}
      {phase.me.participant && phase.step.kind === 'stake' && <AmountForm min={1} max={phase.me.maxStake}
        initial={phase.me.stake ?? 1} busy={busy} label="Тайная ставка" submit={amount => void send({ type: 'finalStake', amount })} />}
      {phase.me.stake !== null && <p>Ваша ставка: {phase.me.stake}</p>}
      {phase.me.participant && phase.step.kind === 'answer' && <form className="grid gap-2"
        onSubmit={event => { event.preventDefault(); void send({ type: 'finalAnswer', text: answer }); }}>
        <label>Ваш ответ<Input value={answer} maxLength={FINAL_ANSWER_MAX_LENGTH} onChange={event => setAnswer(event.target.value)} /></label>
        <Button disabled={busy}>Отправить ответ</Button></form>}
      {phase.me.answer !== null && <p>Ваш принятый ответ: {phase.me.answer || 'Нет ответа'}</p>}
    </>}
  </div>;
}
