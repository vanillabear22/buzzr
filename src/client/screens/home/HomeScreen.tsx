import { LibraryActions } from '../editor/Library.tsx';
import { m } from '@/i18n';
import { Link } from 'react-router';
import { FolderOpen } from 'lucide-react';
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

/** Главная: выбор роли. */
export function HomeScreen() {
  const session = tokens.getHost();

  return (
    <main className="relative flex min-h-dvh flex-col justify-center gap-12 overflow-hidden bg-ink px-6 py-12 md:px-[120px]">
      <div aria-hidden="true" className="bg-glow absolute -top-[260px] left-[220px] h-[640px] w-[1000px]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="home-light" />
        <div className="home-light" />
        <div className="home-light" />
        <div className="home-light" />
        <div className="home-light" />
      </div>
      <div className="relative flex flex-col gap-3">
        <h1><Logo className="text-[56px]" /></h1>
        <p className="text-xl text-haze">{m.home_title()}</p>
      </div>
      <div className="relative grid gap-5 md:grid-cols-3 xl:min-h-[280px]">
        <RoleCard title={m.common_role_host()} text={session ? m.home_host_return({ code: session.code }) : m.home_host_new()}>
          <Button asChild size="main">
            <Link to="/host">{session ? m.home_host_open() : m.home_host_create()}</Link>
          </Button>
        </RoleCard>
        <RoleCard title={m.common_role_player()} text={m.home_player_text()}>
          <Button asChild variant="secondary" size="main">
            <Link to="/play">{m.home_player_join()}</Link>
          </Button>
        </RoleCard>
        <RoleCard title={m.home_own_title()} text={m.home_own_text()}>
          <LibraryActions>
            <Button asChild variant="secondary" size="main">
              <Link to="/editor"><FolderOpen />{m.common_my_packs()}</Link>
            </Button>
          </LibraryActions>
        </RoleCard>
      </div>
    </main>
  );
}
