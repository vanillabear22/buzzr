import { m } from '@/i18n';
import { Link } from 'react-router';
import { tokens } from '@/lib/token-store';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Logo } from '@/ui/logo';

function RoleCard({ title, text, muted = false, children }: { title: string; text: string; muted?: boolean; children: React.ReactNode }) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-3 rounded-2xl p-7', muted ? 'bg-bar' : 'bg-stage')}>
      <h2 className={cn('font-title text-xl font-bold', muted && 'text-haze')}>{title}</h2>
      <p className="flex-1 text-[15px] leading-normal text-haze">{text}</p>
      <div>{children}</div>
    </section>
  );
}

const cardButton = 'h-11 rounded-lg px-4 text-[15px] font-semibold';

/** Главная: выбор роли. */
export function HomeScreen() {
  const session = tokens.getHost();

  return (
    <main className="relative flex min-h-dvh flex-col justify-center gap-12 overflow-hidden bg-ink px-6 py-12 md:px-[120px]">
      <div aria-hidden="true" className="bg-glow absolute -top-[260px] left-[220px] h-[640px] w-[1000px]" />
      <div className="relative flex flex-col gap-3">
        <h1><Logo className="text-[56px]" /></h1>
        <p className="text-xl text-haze">{m.home_title()}</p>
      </div>
      <div className="relative grid gap-5 sm:grid-cols-2 xl:h-[280px] xl:grid-cols-4">
        <RoleCard title={m.home_host_title()} text={session ? m.home_host_return({ code: session.code }) : m.home_host_new()}>
          <Button asChild className={cardButton}>
            <Link to="/host">{session ? m.home_host_open() : m.home_host_create()}</Link>
          </Button>
        </RoleCard>
        <RoleCard title={m.home_player_title()} text={m.home_player_text()}>
          <Button asChild variant="secondary" className={cardButton}>
            <Link to="/play">{m.home_player_join()}</Link>
          </Button>
        </RoleCard>
        <RoleCard title={m.home_screen_title()} text={m.home_screen_text()}>
          <Button asChild variant="secondary" className={cardButton}>
            <Link to="/screen">{m.home_screen_open()}</Link>
          </Button>
        </RoleCard>
        <RoleCard title={m.home_own_title()} text={m.home_own_text()} muted>
          <span className="rounded-md bg-muted px-2 py-[3px] text-xs font-medium text-haze">{m.home_soon()}</span>
        </RoleCard>
      </div>
    </main>
  );
}
