import { m } from '@/i18n';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { Logo } from '@/ui/logo';

/** Входные экраны телефона: строка «Buzzr … справа» и колонка на весь экран. */
export function PhoneShell({ right, children }: { right?: 'home' | { code: string }; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[430px] flex-col gap-4 p-5">
      <header className="flex items-center">
        <Logo />
        <span className="flex-1" />
        {right === 'home' && <HomeLink />}
        {right && right !== 'home' && (
          <p className="text-sm">
            <span className="text-haze">{m.play_room_label()}</span>
            <span className="ml-2 font-mono font-semibold">{right.code}</span>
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
