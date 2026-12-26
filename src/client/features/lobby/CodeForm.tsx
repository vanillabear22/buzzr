import { m } from '@/i18n';
import { useState, type FormEvent } from 'react';
import { ROOM_CODE_LENGTH } from '../../../shared/game/index.ts';
import { normalizeCode } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';

interface CodeFormProps {
  onSubmit: (code: string) => void;
  /** `tv` — без кнопки, переход сразу после 4 символов; `phone` — главная кнопка внизу экрана. */
  variant: 'tv' | 'phone';
  /** Код не подошёл: красная обводка, подпись поля мельче (над полем уже стоит ошибка). */
  invalid?: boolean;
  hint?: string;
  /** Код, с которым пришли на экран ошибки: остаётся в поле. */
  initialCode?: string;
  /** Блок ошибки над полем (role=alert задаёт вызывающий). */
  alert?: React.ReactNode;
}

/** Ввод кода комнаты: нормализуется в заглавные буквы. */
export function CodeForm({ onSubmit, variant, invalid = false, hint, initialCode = '', alert }: CodeFormProps) {
  const [value, setValue] = useState(initialCode);
  const code = normalizeCode(value);
  const tv = variant === 'tv';

  function submit(event: FormEvent) {
    event.preventDefault();
    if (code.length === ROOM_CODE_LENGTH) onSubmit(code);
  }

  function change(next: string) {
    setValue(next);
    const normalized = normalizeCode(next);
    if (tv && normalized.length === ROOM_CODE_LENGTH) onSubmit(normalized);
  }

  return (
    <form onSubmit={submit} className={cn('flex flex-col', tv ? 'items-center gap-10' : 'flex-1 gap-4')}>
      <div className={cn('flex flex-col', tv ? 'items-center gap-10' : 'flex-1 justify-center gap-4')}>
        {alert}
        <label
          htmlFor="room-code"
          className={cn(
            invalid && !tv ? 'mt-2 text-sm text-haze' : 'font-title font-bold',
            tv ? 'text-5xl' : !invalid && 'text-[26px]',
          )}
        >
          {m.common_room_code()}
        </label>
        <input
          id="room-code"
          value={value}
          onChange={(event) => change(event.target.value)}
          maxLength={ROOM_CODE_LENGTH}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          aria-invalid={invalid}
          aria-describedby={hint ? 'room-code-hint' : undefined}
          className={cn(
            'box-border bg-stage pl-[0.3em] text-center font-mono font-semibold tracking-[0.3em] uppercase outline-none focus-visible:ring-4 focus-visible:ring-primary',
            tv ? 'h-40 w-[min(640px,90vw)] rounded-[40px] text-8xl' : 'h-24 w-full rounded-[28px] text-5xl',
            invalid && (tv ? 'shadow-[inset_0_0_0_4px_var(--color-destructive)]' : 'shadow-[inset_0_0_0_3px_var(--color-destructive)]'),
          )}
        />
        {hint && (
          <p id="room-code-hint" className={cn('leading-normal text-haze', tv ? 'text-center text-[26px]' : 'text-[15px]')}>
            {hint}
          </p>
        )}
      </div>
      {!tv && (
        <Button type="submit" size="phone" disabled={code.length !== ROOM_CODE_LENGTH}>
          {m.play_continue()}
        </Button>
      )}
    </form>
  );
}
