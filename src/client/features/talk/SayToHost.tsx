import { SendHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { SAY_MAX_LENGTH, type PlayerView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { formatClock } from '@/lib/clock';
import { useCountdown } from '@/lib/hooks/use-countdown';

const ICON = 'grid size-11 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-4 focus-visible:ring-ink/40 disabled:opacity-60';

/** Сообщение ИИ-ведущему с телефона: строка над игрой. После отправки — отсчёт до следующего. */
export function SayToHost({ say, busy, error, onSay }: {
  say: NonNullable<PlayerView['say']>;
  busy: boolean;
  error: string | null;
  /** `true` — сервер принял. */
  onSay: (text: string) => Promise<boolean>;
}) {
  /** `null` — поле закрыто. */
  const [text, setText] = useState<string | null>(null);
  const left = useCountdown(say.pause, 500)?.remainingMs ?? 0;
  if (text === null || left > 0) {
    return (
      <button type="button" disabled={left > 0} onClick={() => setText('')}
        className="h-11 w-full shrink-0 rounded-full bg-ink/12 px-4 text-base font-semibold outline-none focus-visible:ring-4 focus-visible:ring-ink/40 disabled:font-medium">
        {left > 0 && say.unwelcome ? m.play_host_unwilling() : m.play_say_to_host()}
        {left > 0 && <span className="ml-2 font-mono text-[15px]">{formatClock(left)}</span>}
      </button>
    );
  }
  return (
    <form className="shrink-0" onSubmit={(event) => {
      event.preventDefault();
      if (text.trim()) void onSay(text).then((sent) => { if (sent) setText(null); });
    }}>
      <div className="flex items-center gap-1.5">
        {/* 18 px: на поле мельче 16 px iOS приближает страницу */}
        <input autoFocus aria-label={m.play_say_to_host()} placeholder={m.play_say_to_host()} maxLength={SAY_MAX_LENGTH} value={text} enterKeyHint="send" autoComplete="off"
          onChange={(event) => setText(event.target.value)}
          className="h-11 min-w-0 flex-1 rounded-full bg-ink/10 px-4 text-lg font-medium text-ink outline-none placeholder:text-ink/60 focus-visible:ring-4 focus-visible:ring-ink/40" />
        <button type="submit" disabled={busy || !text.trim()} aria-label={m.play_send_answer()} className={`${ICON} bg-ink text-paper`}><SendHorizontal aria-hidden="true" className="size-5" /></button>
        <button type="button" aria-label={m.common_close()} className={ICON} onClick={() => setText(null)}><X aria-hidden="true" className="size-5" /></button>
      </div>
      {error && <p role="alert" className="px-4 pt-1 font-semibold">{error}</p>}
    </form>
  );
}
