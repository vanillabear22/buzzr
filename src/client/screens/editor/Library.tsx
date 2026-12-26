import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Plus, Upload } from 'lucide-react';
import { m } from '@/i18n';
import { BarDivider, BottomBar, TopBar } from '@/ui/app-bar';
import { Button } from '@/ui/button';
import { ConfirmDialog } from '@/ui/confirm-dialog';
import { Panel } from '@/ui/panel';
import { Spinner } from '@/ui/process-status';
import { Section } from '@/ui/section';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/format';
import { editorJson, editorMessage } from '@/lib/editor';
import { ImportWarningList } from '@/features/packs/ImportWarningList';
import { editor } from '../../../shared/protocol/editor.ts';

/** «Создать пакет» и «Загрузить»; `children` — доп. кнопки в том же ряду. */
export function LibraryActions({ className, children }: { className?: string; children?: React.ReactNode }) {
  const navigate = useNavigate();
  const file = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ReturnType<typeof editor.previewImport.parse>>();
  /** Имя идущего действия. */
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  async function run(action: string, data?: unknown) {
    if (busy) return;
    setBusy(action);
    setError('');
    try {
      const result = await editorJson(action, data);
      if (action === 'import') setPreview(editor.previewImport.parse(result));
      else {
        setPreview(undefined);
        await navigate('/editor/' + editor.document.parse(result).id);
      }
    } catch (err) {
      setPreview(undefined);
      setError(editorMessage(err));
    } finally { setBusy(null); }
  }
  function cancel() {
    if (preview && !busy) {
      void editorJson('confirm', { importId: preview.importId, confirm: false }).catch(() => {});
      setPreview(undefined);
    }
  }
  return <div className={cn('flex flex-wrap items-center gap-2', className)}>
    <Button size="main" disabled={busy !== null} onClick={() => void run('create')}><Plus />{m.ed_create()}</Button>
    <Button size="main" disabled={busy !== null} variant="secondary" onClick={() => file.current?.click()}>{busy === 'import' ? <Spinner /> : <Upload />}{m.ed_import()}</Button>
    {children}
    <input ref={file} type="file" hidden accept=".siq" onChange={(e) => {
      const selected = e.target.files?.[0];
      if (selected) void run('import', selected);
      e.target.value = '';
    }} />
    {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
    <Panel title={preview?.name ?? ''} open={!!preview} onOpenChange={cancel}>
      {preview && <>
        <p>{m.ed_loss()}</p>
        <p>{m.ed_rounds()} · {preview.report.stats.rounds} · {m.ed_questions()} · {preview.report.stats.questions}</p>
        <ImportWarningList warnings={preview.report.warnings} />
        <Button disabled={busy !== null} onClick={() => void run('confirm', { importId: preview.importId, confirm: true })}>{m.ed_confirm()}</Button>
      </>}
    </Panel>
  </div>;
}

export function Library() {
  const [list, setList] = useState<ReturnType<typeof editor.library.parse>>();
  const [error, setError] = useState('');
  const [deletion, setDeletion] = useState<NonNullable<typeof list>[number] | null>(null);
  useEffect(() => {
    let active = true;
    void editorJson('list').then((data) => { if (active) setList(editor.library.parse(data)); })
      .catch((e) => { if (active) setError(editorMessage(e)); });
    return () => { active = false; };
  }, []);
  return <div className="flex h-dvh min-h-[560px] flex-col text-sm">
    <TopBar title={m.common_my_packs()}>
      <BarDivider />
      <span className="text-[13px] text-haze">{m.common_my_packs()}</span>
    </TopBar>
    <main className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
      <Section title={m.common_my_packs()} className="mx-auto max-w-4xl">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {list?.length === 0 && <p className="rounded-[10px] bg-bar p-5 text-center text-sm text-haze">{m.ed_empty()}</p>}
        {!!list?.length && <ul className="flex flex-col gap-2">
          {list.map((row) => <li key={row.id} className="flex items-center gap-3 rounded-lg bg-bar py-1 pr-1 pl-3">
            <Link to={'/editor/' + row.id} className="min-w-0 flex-1 truncate py-1.5 font-medium hover:text-primary hover:underline">{row.name || m.ed_untitled()}</Link>
            <span className="shrink-0 text-xs text-haze">{m.ed_questions()} · {row.questions} · {formatDate(row.updatedAt, { dateStyle: 'medium', timeStyle: 'short' })}</span>
            <Button variant="ghost" size="bar" className="text-haze" onClick={() => setDeletion(row)}>{m.packs_delete()}</Button>
          </li>)}
        </ul>}
      </Section>
      <ConfirmDialog open={deletion !== null} onOpenChange={(open) => { if (!open) setDeletion(null); }}
        title={m.ed_delete_draft_title()} description={m.ed_delete_draft_body({ name: deletion?.name || m.ed_untitled() })}
        action={m.packs_delete()} destructive onAction={() => {
          if (!deletion) return;
          const { id, revision } = deletion;
          void editorJson('remove', { id, revision })
            .then(() => setList((items) => items?.filter((x) => x.id !== id))).catch((e) => setError(editorMessage(e)));
        }} />
    </main>
    <BottomBar>
      <span className="flex-1" />
      <LibraryActions className="flex-row-reverse" />
    </BottomBar>
  </div>;
}
