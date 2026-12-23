import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { m } from '@/i18n';
import { BarDivider, BottomBar, TopBar, barPill } from '@/ui/app-bar';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { Section } from '@/ui/section';
import { cn } from '@/lib/utils';
import { editorJson, editorMessage, requestEditor } from '@/lib/editor';
import { bootstrapHost, createHostRoom } from '@/lib/session';
import { call } from '@/lib/socket';
import { tokens } from '@/lib/token-store';
import { useDraft } from '@/features/editor/use-draft';
import { Board, type Selection } from '@/features/editor/Board';
import { Asset, Field, FileButton, Lines, type Attach } from '@/features/editor/Question';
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

/** Шапка редактора: логотип, «Черновики», дальше контекст и действия черновика. */
function EditorBar({ children }: { children?: React.ReactNode }) {
  return <TopBar title={m.ed_editor()}>
    <BarDivider />
    <Button asChild variant="ghost" size="bar" className="-mx-1.5 text-haze"><Link to="/editor">{m.ed_library()}</Link></Button>
    {children}
  </TopBar>;
}

const issueText = {
  required: m.ed_required(), invalid_price: m.ed_bad_price(),
  standard_required: m.ed_need_round(), final_position: m.ed_last(),
  final_count: m.ed_one(), final_type: m.ed_normal(),
  invalid_range: m.ed_bad_range(), missing_media: m.ed_missing(),
  unsupported_media: m.ed_bad_media(), duplicate_id: m.ed_duplicate_id(),
};
const fields: Record<string, string> = {
  name: m.ed_name(), rounds: m.ed_rounds(), themes: m.ed_themes(), questions: m.ed_questions(), content: m.ed_question(),
  answers: m.play_correct_answer(), price: m.ed_price(), priceRange: m.ed_range(), type: m.ed_type(), logo: m.ed_cover(),
  answerContent: m.ed_reveal(), kind: m.ed_round(),
};

function Workspace({ initial }: { initial: DraftDocument }) {
  const navigate = useNavigate();
  const work = useDraft(initial);
  const { draft, change } = work;
  const [selection, select] = useState<Selection>([0, -1, -1]);
  const [details, setDetails] = useState(false);
  const [checked, check] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const result = preparePack(draft, work.paths);
  const issues = result.ok ? [] : result.issues;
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
      const parent = nodeId ? document.querySelector('[data-node="' + CSS.escape(nodeId) + '"]') : document;
      const field = path.findLast((x) => typeof x === 'string');
      const el = parent?.querySelector<HTMLElement>('[data-field="' + field + '"]');
      el?.focus();
      el?.scrollIntoView({ block: 'center' });
    });
  }

  async function perform(action: 'export' | 'play' | 'copy' | 'retry') {
    setError('');
    if ((action === 'export' || action === 'play') && issues.length) { check(true); return; }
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
  return <div className="flex h-dvh min-h-[560px] flex-col text-sm">
    <EditorBar>
      <span aria-hidden="true" className="text-haze">›</span>
      <span className="min-w-0 truncate text-[13px] font-medium">{draft.name || m.ed_untitled()}</span>
      <span role="status" className={cn(barPill, 'max-w-[40%] truncate', work.error && 'text-destructive')}>
        {work.error || (work.dirty || work.uploading ? m.ed_saving() : m.ed_saved())}
      </span>
      <span className="flex-1" />
      {work.conflict ? <>
        <Button size="bar" onClick={() => void perform('copy')} disabled={busy}>{m.ed_copy()}</Button>
        <Button size="bar" variant="secondary" onClick={() => location.reload()}>{m.ed_reload()}</Button>
      </> : work.error && <Button size="bar" onClick={() => void perform('retry')}>{m.ed_retry()}</Button>}
    </EditorBar>
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
      {checked && <Section title={m.ed_check()} className="max-h-64 shrink-0 overflow-auto">
        {!issues.length && <p>{m.ed_ready()}</p>}
        {issues.map((issue, i) => {
          const path = issue.path;
          const r = draft.rounds[Number(path[1])];
          const t = r?.themes[Number(path[3])];
          const field = String(path.findLast((x) => typeof x === 'string'));
          const label = [r && (r.name || m.ed_round()), t && (t.name || m.ed_theme()),
            typeof path[5] === 'number' && '#' + (path[5] + 1), fields[field], issueText[issue.code]].filter(Boolean).join(' · ');
          return <button className="rounded-lg bg-bar px-3 py-2 text-left hover:text-primary" key={i} onClick={() => focus(issue)}>{label}</button>;
        })}
      </Section>}
      <fieldset disabled={busy || work.uploading} className="flex min-w-0 flex-col gap-4">
        <Section title={m.ed_pack()} aside={
          <Button variant="ghost" size="bar" className="text-haze" aria-expanded={details} onClick={() => setDetails(!details)}>{m.ed_info()}</Button>
        }>
          <Input aria-label={m.ed_name()} className="h-11 font-title text-lg md:text-lg" data-field="name"
            placeholder={m.ed_title()} value={draft.name} onChange={(e) => change((d) => { d.name = e.target.value; })} />
          {details && <div className="mt-2 grid items-start gap-4 md:grid-cols-2">
            <Field title={m.ed_description()} value={draft.comment ?? ''} set={(v) => change((d) => { d.comment = v; })} />
            <Field title={m.ed_tags()} value={draft.tags.join(',')} set={(v) => change((d) => { d.tags = v ? v.split(',') : []; })} />
            <Lines title={m.ed_authors()} value={draft.authors} set={(v) => change((d) => { d.authors = v; })} />
            <Lines title={m.ed_sources()} value={draft.sources} set={(v) => change((d) => { d.sources = v; })} />
            <div className="flex flex-wrap items-start gap-3 py-2" data-field="logo" tabIndex={-1}>
              <FileButton title={m.ed_cover()} attach={attach} cover apply={(path) => change((d) => { d.logo = path; })} />
              {draft.logo && <>
                <Button variant="ghost" size="bar" className="text-haze" onClick={() => change((d) => { delete d.logo; })}>{m.packs_delete()}</Button>
                <div className="basis-full"><Asset key={draft.logo} id={initial.id} item={{ kind: 'image', src: draft.logo, placement: 'screen', waitForFinish: true }} /></div>
              </>}
            </div>
          </div>}
        </Section>
        <Board id={initial.id} draft={draft} change={change} attach={attach} selection={selection} select={select}
          invalid={new Set(issues.map((i) => i.nodeId ?? ''))} />
      </fieldset>
    </main>
    <BottomBar>
      <Button variant="secondary" size="bar" aria-expanded={checked} onClick={() => check(!checked)}>{m.ed_check()} · {issues.length}</Button>
      <Button variant="secondary" size="bar" disabled={blocked} onClick={() => void perform('export')}>{m.ed_download()}</Button>
      <span className="flex-1" />
      {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
      <Button size="main" disabled={blocked} onClick={() => void perform('play')}>{m.ed_play()}</Button>
    </BottomBar>
  </div>;
}
