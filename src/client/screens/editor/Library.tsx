import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { m } from '@/i18n';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/panel';
import { formatDate } from '@/lib/format';
import { editorJson, editorMessage } from '@/lib/editor';
import { warningText, warningContext } from '@/features/packs/import-warnings';
import { editor } from '../../../shared/protocol/editor.ts';

export function LibraryActions() {
  const navigate = useNavigate();
  const file = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ReturnType<typeof editor.previewImport.parse>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: string, data?: unknown) {
    if (busy) return;
    setBusy(true);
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
    } finally { setBusy(false); }
  }
  function cancel() {
    if (preview && !busy) {
      void editorJson('confirm', { importId: preview.importId, confirm: false }).catch(() => {});
      setPreview(undefined);
    }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <Button disabled={busy} onClick={() => void run('create')}>{m.ed_create()}</Button>
    <Button disabled={busy} variant="secondary" onClick={() => file.current?.click()}>{m.ed_import()}</Button>
    <input ref={file} type="file" hidden accept=".siq" onChange={(e) => {
      const selected = e.target.files?.[0];
      if (selected) void run('import', selected);
      e.target.value = '';
    }} />
    {error && <p role="alert">{error}</p>}
    <Panel title={preview?.name ?? ''} open={!!preview} onOpenChange={cancel}>
      {preview && <>
        <p>{m.ed_loss()}</p>
        <p>{m.ed_rounds()} · {preview.report.stats.rounds} · {m.ed_questions()} · {preview.report.stats.questions}</p>
        {preview.report.warnings.map((w, index) => <p key={index}>{warningContext(w)} {warningText(w)}</p>)}
        <Button disabled={busy} onClick={() => void run('confirm', { importId: preview.importId, confirm: true })}>{m.ed_confirm()}</Button>
      </>}
    </Panel>
  </div>;
}

export function Library() {
  const [list, setList] = useState<ReturnType<typeof editor.library.parse>>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void editorJson('list').then((data) => { if (active) setList(editor.library.parse(data)); })
      .catch((e) => { if (active) setError(editorMessage(e)); });
    return () => { active = false; };
  }, []);
  return <main className="mx-auto max-w-4xl space-y-6 p-8">
    <Link className="text-primary" to="/">← {m.play_home_link()}</Link>
    <h1 className="font-title text-3xl">{m.ed_library()}</h1>
    <LibraryActions />
    {error && <p role="alert">{error}</p>}
    {list?.length === 0 && <p className="text-haze">{m.ed_empty()}</p>}
    {list?.map((row) => <div key={row.id} className="flex items-center gap-4 rounded-xl bg-stage p-5">
      <Link to={'/editor/' + row.id} className="flex-1 truncate font-semibold text-primary">{row.name || m.ed_untitled()}</Link>
      <span className="text-sm text-haze">{m.ed_questions()} · {row.questions} · {formatDate(row.updatedAt, { dateStyle: 'medium', timeStyle: 'short' })}</span>
      <Button variant="ghost" onClick={() => {
        if (window.confirm(m.ed_delete_draft())) {
          void editorJson('remove', { id: row.id, revision: row.revision })
            .then(() => setList((items) => items?.filter((x) => x.id !== row.id))).catch((e) => setError(editorMessage(e)));
        }
      }}>{m.packs_delete()}</Button>
    </div>)}
  </main>;
}
