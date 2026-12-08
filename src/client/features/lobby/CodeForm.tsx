import { m } from '@/i18n';
import { useState, type FormEvent } from 'react';
import { ROOM_CODE_LENGTH } from '../../../shared/game/index.ts';
import { normalizeCode } from '@/lib/format';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { Label } from '@/ui/label';

interface CodeFormProps {
  onSubmit: (code: string) => void;
  submitLabel: string;
}

/** Ввод кода комнаты: нормализуется в заглавные буквы. */
export function CodeForm({ onSubmit, submitLabel }: CodeFormProps) {
  const [value, setValue] = useState('');
  const code = normalizeCode(value);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (code.length === ROOM_CODE_LENGTH) onSubmit(code);
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="room-code">{m.game_room_code()}</Label>
        <Input
          id="room-code"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          maxLength={ROOM_CODE_LENGTH}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          placeholder={m.game_room_code_placeholder()}
          className="h-14 text-center font-mono text-3xl tracking-[0.4em] uppercase placeholder:text-base placeholder:tracking-normal placeholder:normal-case md:text-3xl"
        />
      </div>
      <Button type="submit" size="lg" disabled={code.length !== ROOM_CODE_LENGTH} className="h-12 text-base">
        {submitLabel}
      </Button>
    </form>
  );
}
