import { Link } from 'react-router';
import type { editor } from '../../../shared/protocol/editor.ts';
import type { z } from 'zod';
import { m } from '@/i18n';
import { formatDate } from '@/lib/format';
import { Button } from '@/ui/button';

export type OwnPack = z.infer<typeof editor.library>[number];

/** Список «Моих пакетов» в лобби: готовый черновик можно выбрать, с ошибками — только открыть в редакторе. */
export function OwnPacks({ packs, disabled, onPick }: { packs: OwnPack[]; disabled: boolean; onPick: (pack: OwnPack) => void }) {
  if (!packs.length) {
    return <div className="flex flex-col items-center gap-3 rounded-[10px] bg-bar p-5 text-center text-sm text-haze">
      <p>{m.packs_own_empty()}</p>
      <Button asChild variant="secondary" size="bar"><Link to="/editor">{m.packs_own_editor()}</Link></Button>
    </div>;
  }
  return <ul className="flex flex-col gap-2">
    {packs.map((pack) => <li key={pack.id} className="flex items-center gap-3 rounded-lg bg-bar py-1 pr-1 pl-3">
      <div className="min-w-0 flex-1 py-1.5">
        <p className="truncate font-medium">{pack.name || m.ed_untitled()}</p>
        <p className="text-xs text-haze">{m.ed_questions()} · {pack.questions} · {formatDate(pack.updatedAt, { dateStyle: 'medium', timeStyle: 'short' })}</p>
      </div>
      {pack.issues
        ? <>
          <span className="shrink-0 text-xs text-destructive">{m.packs_own_issues({ count: pack.issues })}</span>
          <Button asChild variant="ghost" size="bar" className="text-haze"><Link to={'/editor/' + pack.id}>{m.packs_own_fix()}</Link></Button>
        </>
        : <Button size="bar" disabled={disabled} onClick={() => onPick(pack)}>{m.packs_own_pick()}</Button>}
    </li>)}
  </ul>;
}
