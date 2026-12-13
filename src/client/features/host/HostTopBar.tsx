import { m } from '@/i18n';
import { Button } from '@/ui/button';
import { Logo } from '@/ui/logo';

/**
 * Шапка пульта (HostTopBar). Пока только вариант лобби: «Buzzr | Комната KX7Q [Лобби] … Открыть экран».
 * Игровой вариант (раунд, фаза, таймеры, «Отменить», меню) — при переносе части «Раунд, табло, итоги».
 */
export function HostTopBar({ code }: { code: string | null }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-3.5 bg-bar px-5">
      <h1><Logo className="text-base" /><span className="sr-only"> · {m.host_screen_title()}</span></h1>
      {code && (
        <>
          <span aria-hidden="true" className="h-5 w-px bg-muted" />
          <p className="flex items-center gap-2">
            <span className="text-[13px] text-haze">{m.host_lobby_room_code()}</span>
            <span aria-label={m.host_lobby_room_code_aria({ code: code.split('').join(' ') })} className="font-mono text-sm font-semibold">
              {code}
            </span>
          </p>
          <span className="rounded-md bg-muted px-2 py-[3px] text-xs font-medium text-haze">{m.host_screen_lobby()}</span>
          <span className="flex-1" />
          <Button asChild variant="secondary" size="sm" className="h-[34px] rounded-lg text-[13px] font-semibold">
            <a href={`/screen/${code}`} target="_blank" rel="noreferrer">{m.host_screen_open_screen()}</a>
          </Button>
        </>
      )}
    </header>
  );
}
