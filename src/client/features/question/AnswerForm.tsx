import { useEffect, useState } from 'react';
import { FINAL_ANSWER_MAX_LENGTH, type PhoneOption, type TimerView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { playerText } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { createAutoSend } from './auto-send.ts';
import { OptionForm } from './OptionForm.tsx';

/**
 * Письменный ответ на телефоне: финал, групповой вопрос (Fin-Phone-Answer, Fin-Phone-Answer-Done) и ответ нажавшего
 * при автоведущем. Текст или вариант; в финале и групповом сданное можно изменить, пока ответили не все.
 */
export function AnswerForm({ heading, texts, options, answer, answerText, color, busy, countdown, autoSend = null, onSubmit }: {
  heading: string;
  texts: readonly string[];
  /** Пусто — ответ текстом. */
  options: readonly PhoneOption[];
  /** Что уже сдано: текст или метка варианта. */
  answer: string | null;
  answerText: string | null;
  color: number;
  busy: boolean;
  countdown: React.ReactNode;
  /** Отсчёт, в конце которого набранное уходит само. */
  autoSend?: TimerView | null;
  onSubmit: (text: string) => void;
}) {
  const [editing, setEditing] = useState(answer === null);
  const [text, setText] = useState(answer ?? '');
  const remainingMs = useCountdown(autoSend)?.remainingMs ?? null;
  const [sendOnZero] = useState(createAutoSend);
  useEffect(() => sendOnZero(remainingMs, () => onSubmit(text)));
  if (!editing && answer !== null) {
    return (
      <>
        <div role="status" className="flex flex-1 flex-col justify-center gap-3 px-1.5">
          <p className="text-lg font-medium">{m.play_answer_accepted()}</p>
          <p className="font-title text-[44px] leading-[1.1] font-bold wrap-anywhere">{answerText || m.common_no_answer()}</p>
          <p className="text-lg leading-[1.4]">{m.play_can_change_answer()}</p>
          {countdown}
        </div>
        <button type="button" className="h-16 w-full shrink-0 rounded-[28px] bg-ink/12 text-xl font-semibold" onClick={() => setEditing(true)}>
          {m.play_change_answer()}
        </button>
      </>
    );
  }
  const submit = (value: string) => {
    onSubmit(value);
    setEditing(false);
  };
  const question = (
    <section aria-label={m.play_question_text()} className="flex min-h-0 flex-col gap-2.5 overflow-y-auto px-1.5 pt-1">
      <p className="text-[15px] font-semibold">{heading}</p>
      {texts.map((t, i) => <p key={i} className="text-[21px] leading-[1.32] font-medium wrap-anywhere">{t}</p>)}
      {countdown}
    </section>
  );
  if (options.length > 0) {
    return (
      <OptionForm options={options} initial={answer} color={color} busy={busy} button={m.play_send_answer()} onSubmit={submit}>
        {question}
      </OptionForm>
    );
  }
  return (
    <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={(event) => {
      event.preventDefault();
      submit(text);
    }}>
      {question}
      <span className="flex-1" />
      <label className="flex flex-col gap-2">
        <span className="flex text-sm font-semibold">
          {m.common_your_answer()}
          <span className="flex-1" />
          <span aria-hidden="true" className="font-mono font-normal">{text.length} / {FINAL_ANSWER_MAX_LENGTH}</span>
        </span>
        <textarea rows={2} maxLength={FINAL_ANSWER_MAX_LENGTH} value={text} onChange={(event) => setText(event.target.value)}
          className="resize-none rounded-[22px] bg-ink/10 px-[18px] py-4 text-[22px] font-semibold text-ink outline-none focus-visible:ring-4 focus-visible:ring-ink/40" />
      </label>
      <button disabled={busy} className={cn('h-[88px] w-full shrink-0 rounded-[44px] bg-ink text-[22px] font-semibold outline-none focus-visible:ring-4 focus-visible:ring-ink/40 disabled:opacity-60', playerText(color))}>
        {m.play_send_answer()}
      </button>
    </form>
  );
}
