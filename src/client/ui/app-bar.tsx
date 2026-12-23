import { HomeLogo } from '@/ui/logo';

export const BarDivider = () => <span aria-hidden="true" className="h-5 w-px shrink-0 bg-muted" />;
export const barPill = 'rounded-md bg-muted px-2 py-[3px] text-xs font-medium whitespace-nowrap text-haze';

/** Шапка широкого экрана: логотип → главная, дальше контекст и действия экрана (`children`). */
export function TopBar({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-3.5 bg-bar px-5">
      <h1><HomeLogo logoClassName="text-base" /><span className="sr-only"> · {title}</span></h1>
      {children}
    </header>
  );
}

/** Нижняя панель широкого экрана: вторичные действия слева, статус и главная кнопка справа. */
export function BottomBar({ children }: { children: React.ReactNode }) {
  return <footer className="flex min-h-18 shrink-0 flex-wrap items-center gap-3 bg-bar px-6 py-3">{children}</footer>;
}
