import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { m } from '@/i18n';
import { BadgeCheck, CircleAlert, LoaderCircle, SaveCheck, Trash2 } from 'lucide-react';
import { BarDivider, TopBar } from '@/ui/app-bar';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { Panel } from '@/ui/panel';
import { cn } from '@/lib/utils';
import { editorJson, editorMessage, requestEditor } from '@/lib/editor';
import { bootstrapHost, createHostRoom } from '@/lib/session';
import { call } from '@/lib/socket';
import { tokens } from '@/lib/token-store';
import { useDraft } from '@/features/editor/use-draft';
import { Board, type Selection } from '@/features/editor/Board';
import { Asset, Field, FileButton, Lines, Problem, type Attach } from '@/features/editor/Question';
import { issueMap, subtree } from '@/features/editor/names';
import { editor, type DraftDocument } from '../../../shared/protocol/editor.ts';
import { preparePack } from '../../../shared/pack/draft.ts';

export function EditorScreen() {
  const { id } = useParams();
  const [doc, setDoc] = useState<DraftDocument>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void editorJson('get', { id }).then((data) => { if (active) setDoc(editor.document.parse(data)); })
      .catch((e) => { if (active) setError(editorMessage(e)); });
    return () => { active = false; };
  }, [id]);
  if (!doc || doc.id !== id) return <div className="flex h-dvh min-h-[560px] flex-col text-sm">
    <EditorBar />
    <main className={cn('px-6 py-5', error ? 'text-destructive' : 'text-haze')}><p role={error ? 'alert' : 'status'}>{error || '…'}</p></main>
  </div>;
  return <Workspace key={doc.id} initial={doc} />;
}

/** Шапка, пока черновик не открыт: путь назад к черновикам. */
function EditorBar() {
  return <TopBar title={m.ed_editor()}>
    <BarDivider />
    <Button asChild variant="ghost" size="bar" className="-mx-1.5 text-haze"><Link to="/editor">{m.ed_library()}</Link></Button>
  </TopBar>;
}

function Workspace({ initial }: { initial: DraftDocument }) {
  const navigate = useNavigate();
  const work = useDraft(initial);
  const { draft, change } = work;
  const [selection, setSelection] = useState<Selection>([0, -1, -1]);
  // Только что созданный элемент не ругается, пока с него не ушли; в новом пакете молчат и ошибки пакета.
  const [hush, setHush] = useState<'none' | 'node' | 'all'>(initial.draft.rounds.length ? 'none' : 'all');
  function select(v: Selection, fresh = false) {
    setSelection(v);
    setHush((h) => !fresh ? 'none' : h === 'all' ? 'all' : 'node');
  }
  const [details, setDetails] = useState(false);
  const [next, setNext] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const result = preparePack(draft, work.paths);
  const issues = result.ok ? [] : result.issues;
  const quiet = new Set<string | null>(hush === 'none' ? [] : subtree(draft, selection));
  if (hush === 'all') quiet.add(null);
  const shown = issues.filter((i) => !quiet.has(i.nodeId));
  const packProblems = issueMap(shown, null);
  const attach: Attach = (file, apply) => {
    setError('');
    void work.upload(file).then(apply).catch((e) => setError(editorMessage(e)));
  };

  function focus(issue: typeof issues[number]) {
    const { path, nodeId } = issue;
    const pos = (i: number) => typeof path[i] === 'number' ? path[i] : -1;
    select([Math.max(0, pos(1)), pos(3), pos(5)]);
    if (path[0] === 'logo') setDetails(true);
    requestAnimationFrame(() => {
      // У темы два узла: строка на табло и панель выделенной темы.
      const parents = nodeId ? [...document.querySelectorAll('[data-node="' + CSS.escape(nodeId) + '"]')] : [document];
      const field = path.findLast((x) => typeof x === 'string');
      const el = parents.map((p) => p.querySelector<HTMLElement>('[data-field="' + field + '"]')).find(Boolean);
      el?.focus();
      el?.scrollIntoView({ block: 'center' });
    });
  }

  async function perform(action: 'export' | 'play' | 'copy' | 'retry') {
    setError('');
    if ((action === 'export' || action === 'play') && issues[0]) { focus(issues[0]); return; }
    setBusy(true);
    try {
      if (action === 'copy') {
        const copy = await work.copy();
        await navigate('/editor/' + copy.id);
        return;
      }
      const { id, revision } = await work.flush();
      if (action === 'export') {
        const res = await requestEditor('export', { id, revision });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(await res.blob());
        link.download = draft.name.replace(/[\\/:*?"<>|]/g, '_') + '.siq';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
      if (action === 'play') {
        const start = await bootstrapHost(call, tokens);
        if (!start.session && !window.confirm(m.ed_new_room())) return;
        const session = start.session ?? await createHostRoom(call, tokens);
        if (!window.confirm(m.ed_room({ code: session.code }))) return;
        await requestEditor('play', { id, revision }, session.hostToken);
        await navigate('/host');
      }
    } catch (e) { setError(editorMessage(e)); }
    finally { setBusy(false); }
  }

  const blocked = busy || work.uploading || !!work.error;
  const locked = busy || work.uploading;
  const saveText = work.error || (work.dirty || work.uploading ? m.ed_saving() : m.ed_saved());
  return <div className="flex h-dvh min-h-[560px] flex-col text-sm">
    <TopBar title={m.ed_editor()}>
      <BarDivider />
      <Input aria-label={m.ed_name()} data-field="name" disabled={locked} aria-invalid={!!packProblems.name} placeholder={m.ed_title()} value={draft.name}
        className="h-9 w-auto max-w-md min-w-24 border-transparent bg-transparent field-sizing-content font-title text-[15px] font-semibold hover:bg-muted md:text-[15px] dark:bg-transparent"
        onChange={(e) => change((d) => { d.name = e.target.value; })} />
      <span role="status" title={saveText} className={cn('flex min-w-0 items-center gap-1.5 text-[13px] text-haze', work.error && 'text-destructive')}>
        {work.error ? <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
          : work.dirty || work.uploading ? <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
            : <SaveCheck aria-hidden="true" className="size-4" />}
        <span className={cn('truncate', !work.error && 'sr-only')}>{saveText}</span>
      </span>
      <Button variant="ghost" size="bar" className={packProblems.logo ? 'text-destructive' : 'text-haze'} aria-expanded={details} onClick={() => setDetails(true)}>{m.ed_info()}</Button>
      <span className="flex-1" />
      {error && <p role="alert" className="min-w-0 truncate text-[13px] text-destructive">{error}</p>}
      {work.conflict ? <>
        <Button size="bar" onClick={() => void perform('copy')} disabled={busy}>{m.ed_copy()}</Button>
        <Button size="bar" variant="secondary" onClick={() => location.reload()}>{m.ed_reload()}</Button>
      </> : work.error && <Button size="bar" onClick={() => void perform('retry')}>{m.ed_retry()}</Button>}
      {issues.length
        ? <Button variant="secondary" size="bar" className="text-destructive" title={m.ed_next_issue()} onClick={() => {
          focus(issues[next % issues.length]!);
          setNext(next + 1);
        }}>{m.ed_check()} · {issues.length}</Button>
        : <span role="status" title={m.ed_ready()} className="flex text-primary">
          <BadgeCheck aria-hidden="true" className="size-5" /><span className="sr-only">{m.ed_ready()}</span>
        </span>}
      <Button variant="ghost" size="bar" className="text-haze" disabled={blocked} onClick={() => void perform('export')}>{m.ed_download()}</Button>
      <Button size="bar" disabled={blocked} onClick={() => void perform('play')}>{m.ed_play()}</Button>
    </TopBar>
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
      <fieldset disabled={locked} className="flex min-w-0 flex-col gap-4">
        <Board id={initial.id} draft={draft} change={change} attach={attach} selection={selection} select={select}
          issues={shown} />
      </fieldset>
    </main>
    <Panel side="right" title={m.ed_info()} open={details} onOpenChange={setDetails}>
      <fieldset disabled={locked} className="grid gap-4">
        <Field title={m.ed_description()} value={draft.comment ?? ''} set={(v) => change((d) => { d.comment = v; })} />
        <Field title={m.ed_tags()} value={draft.tags.join(',')} set={(v) => change((d) => { d.tags = v ? v.split(',') : []; })} />
        <Lines title={m.ed_authors()} value={draft.authors} set={(v) => change((d) => { d.authors = v; })} />
        <Lines title={m.ed_sources()} value={draft.sources} set={(v) => change((d) => { d.sources = v; })} />
        <div className="flex flex-wrap items-start gap-3 py-2" data-field="logo" tabIndex={-1}>
          <FileButton title={m.ed_cover()} attach={attach} cover apply={(path) => change((d) => { d.logo = path; })} />
          <Problem texts={packProblems.logo} />
          {draft.logo && <>
            <Button variant="ghost" size="icon-sm" className="text-haze hover:text-destructive" aria-label={m.packs_delete()} title={m.packs_delete()}
              onClick={() => change((d) => { delete d.logo; })}><Trash2 /></Button>
            <div className="basis-full"><Asset key={draft.logo} id={initial.id} item={{ kind: 'image', src: draft.logo, placement: 'screen', waitForFinish: true }} /></div>
          </>}
        </div>
      </fieldset>
    </Panel>
  </div>;
}
