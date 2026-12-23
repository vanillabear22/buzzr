import type { ImportWarning } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { cn } from '@/lib/utils';
import { groupWarnings } from './import-warnings.ts';

/** Отчёт импорта: темы, под каждой — строки «текст — N вопросов: цены». */
export function ImportWarningList({ warnings, className }: { warnings: readonly ImportWarning[]; className?: string }) {
  return (
    <ul className={cn('space-y-2', className)}>
      {groupWarnings(warnings).map(({ key, place, lines }) => (
        <li key={key} className="wrap-anywhere">
          {place && <p className="text-muted-foreground">{place}</p>}
          {lines.map(({ text, prices }) => (
            <p key={text}>
              {prices.length > 0 ? m.import_warning_questions({ text, count: prices.length, prices: prices.join(', ') }) : text}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}
