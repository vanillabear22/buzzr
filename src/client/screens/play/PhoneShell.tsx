import { m } from '@/i18n';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { HomeLogo } from '@/ui/logo';

/** Входные экраны телефона: строка «Buzzr (на главную) … код комнаты» и колонка на весь экран. */
export function PhoneShell({ code, children }: { code?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[430px] flex-col gap-4 p-5">
      <header className="flex items-center">
        <HomeLogo />
        <span className="flex-1" />
        {code && (
          <p className="text-sm">
            <span className="text-haze">{m.play_room_label()}</span>
            <span className="ml-2 font-mono font-semibold">{code}</span>
          </p>
        )}
      </header>
      {children}
    </div>
  );
}

export function HomeLink({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      className={cn('rounded-md text-sm text-primary hover:text-[#ddd3ff] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary', className)}
    >
      {m.play_home_link()}
    </Link>
  );
}
