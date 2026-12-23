import { Link } from 'react-router';
import { m } from '@/i18n';
import { cn } from '@/lib/utils';

/** Логотип Buzzr — слово Unbounded; размер задаёт `className`. Единственное место, где определено его начертание. */
export function Logo({ className }: { className?: string }) {
  return <span className={cn('font-title text-xl font-bold', className)}>Buzzr</span>;
}

/** Логотип-ссылка на главную — одна на всех экранах; отдельной кнопки «На главную» в шапке нет. */
export function HomeLogo({ className, logoClassName }: { className?: string; logoClassName?: string }) {
  return (
    <Link
      to="/"
      aria-label={m.common_logo_home()}
      title={m.play_home_link()}
      className={cn('rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary', className)}
    >
      <Logo className={logoClassName} />
    </Link>
  );
}
