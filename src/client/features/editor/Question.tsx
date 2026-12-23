import { StageText } from '@/ui/stage-text';
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { m } from '@/i18n';
import { requestEditor } from '@/lib/editor';
import { cn } from '@/lib/utils';
import { Input } from '@/ui/input';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/panel';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select';
import { QuestionType, type ContentItem } from '../../../shared/pack/schema.ts';
import type { Cell } from './use-draft.ts';

import { names } from './names.ts';
import { TypeIcon } from './TypeIcon.tsx';

export function Field({ title, value, set, field }: {
  title: string; value: string; set: (s: string) => void; field?: string;
}) {
  return <label className="grid gap-1.5 text-[13px] text-haze">{title}
    <Input className="text-paper" data-field={field} value={value} onChange={(e) => set(e.target.value)} />
  </label>;
}

/** Причины ошибки мелкой строкой под полем. */
export function Problem({ texts }: { texts?: string[] | undefined }) {
  if (!texts?.length) return null;
  return <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-destructive">{texts.map((t, i) => <span key={i}>{t}</span>)}</p>;
}

export function Lines({ title, value, set, field, error }: {
  title: string; value: string[]; set: (v: string[]) => void; field?: string; error?: string[] | undefined;
}) {
  return <label className="grid gap-1.5 text-[13px] text-haze">{title}
    <textarea rows={2} aria-invalid={!!error} data-field={field}
      className="rounded-lg bg-ink p-3 text-sm text-paper outline-none focus-visible:ring-2 focus-visible:ring-primary aria-invalid:ring-1 aria-invalid:ring-destructive"
      value={value.join('\n')} onChange={(e) => set(e.target.value ? e.target.value.split('\n') : [])} />
    <Problem texts={error} />
  </label>;
}

export function Asset({ id, item }: { id: string; item: Exclude<ContentItem, { kind: 'text' }> }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let src = '';
    void requestEditor('media', { id, path: item.src }).then((res) => res.blob()).then((blob) => {
      if (active) { src = URL.createObjectURL(blob); setUrl(src); }
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (src) URL.revokeObjectURL(src); };
  }, [id, item.src]);
  if (failed || item.kind === 'html') return <p>{m.ed_media_failed()}</p>;
  if (!url) return <span>…</span>;
  const props = { src: url, className: 'mx-auto max-h-[34vh] max-w-full rounded-lg', onError: () => setFailed(true) };
  if (item.kind === 'image') return <img {...props} alt={m.ed_image()} />;
  return item.kind === 'video' ? <video {...props} controls /> : <audio {...props} controls />;
}

export type Attach = (file: File, apply: (path: string) => void) => void;

export function FileButton({ attach, apply, cover = false, title }: {
  attach: Attach; apply: (path: string) => void; cover?: boolean; title: string;
}) {
  return <label className="relative inline-flex h-[34px] cursor-pointer items-center rounded-lg bg-muted px-3 text-[13px] font-semibold hover:bg-accent focus-within:ring-2 focus-within:ring-primary">
    {title}
    <input type="file" className="absolute inset-0 w-full cursor-pointer opacity-0"
      accept={cover ? 'image/png,image/jpeg,image/webp,image/gif,image/avif' : 'image/png,image/jpeg,image/webp,image/gif,image/avif,audio/mpeg,audio/mp4,video/mp4'}
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) attach(file, apply);
        e.target.value = '';
      }} />
  </label>;
}

type SetCell = (fn: (cell: Cell) => void) => void;
function block(path: string): ContentItem {
  const kind = path.startsWith('Images/') ? 'image' : path.startsWith('Audio/') ? 'audio' : 'video';
  return { kind, src: path, placement: 'screen', waitForFinish: true };
}

function Blocks({ id, items, apply, attach, title, field, error }: {
  id: string; items: ContentItem[]; apply: (fn: (list: ContentItem[]) => void) => void;
  attach: Attach; title: string; field: string; error?: string[] | undefined;
}) {
  return <div className="grid gap-1.5"><section tabIndex={-1} data-field={field} className={cn('space-y-3 rounded-lg bg-bar p-3', error && 'ring-1 ring-destructive')}>
    <h3 className="text-[13px] font-semibold text-haze">{title}</h3>
    {items.map((item, i) => <div key={i} className="grid gap-2">
      {item.kind === 'text' ? <textarea aria-label={title} className="rounded-lg bg-ink p-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-primary" rows={3}
        value={item.text} onChange={(e) => apply((list) => { list[i] = { ...item, text: e.target.value }; })} />
        : <Asset id={id} key={item.src} item={item} />}
      <div className="flex flex-wrap gap-2">
        {[-1, 1].map((delta) => <Button key={delta} variant="secondary" size="icon-sm"
          disabled={!items[i + delta]} aria-label={delta < 0 ? m.ed_up() : m.ed_down()} title={delta < 0 ? m.ed_up() : m.ed_down()}
          onClick={() => apply((list) => { list.splice(i + delta, 0, ...list.splice(i, 1)); })}>{delta < 0 ? <ChevronUp /> : <ChevronDown />}</Button>)}
        {item.kind !== 'text' && <FileButton title={m.ed_replace()} attach={attach} apply={(p) => apply((list) => { list[i] = block(p); })} />}
        <Button size="icon-sm" variant="ghost" className="text-haze hover:text-destructive" aria-label={m.packs_delete()} title={m.packs_delete()}
          onClick={() => apply((list) => list.splice(i, 1))}><Trash2 /></Button>
      </div>
    </div>)}
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="bar" onClick={() => apply((list) => list.push({ kind: 'text', placement: 'screen', text: '' }))}>{m.ed_text()}</Button>
      <FileButton title={m.ed_media()} attach={attach} apply={(p) => apply((list) => list.push(block(p)))} />
    </div>
  </section><Problem texts={error} /></div>;
}

export function Question({ id, q, set, final, attach, errors }: {
  id: string; q: Cell; set: SetCell; final: boolean; attach: Attach; errors: Partial<Record<string, string[]>>;
}) {
  const [preview, show] = useState(false);
  const [answer, reveal] = useState(false);
  // Свёрнутый блок подсказывает, что внутри уже есть данные.
  const filled = ([[m.ed_wrong(), q.wrongAnswers.length], [m.ed_note(), q.comment], [m.ed_authors(), q.authors.length],
    [m.ed_sources(), q.sources.length]] as const).filter(([, v]) => v).map(([name]) => name);
  // Раскладка по ширине панели, а не окна: две колонки — вопрос слева, ответ справа. Порядок DOM = порядок чтения.
  return <div className="@container">
    <div className="grid items-start gap-4 @3xl:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-end gap-3">
          {!final && <label className="grid w-24 gap-1.5 text-[13px] text-haze">{m.ed_price()}
            <Input type="number" min={0} data-field="price" aria-invalid={!!errors.price} className="text-paper" value={q.price ?? ''}
              onChange={(e) => set((x) => { x.price = e.target.value === '' ? null : Number(e.target.value); })} /></label>}
          <label className="grid grow gap-1.5 text-[13px] text-haze">{m.ed_type()}
            <Select value={q.type} onValueChange={(v) => set((x) => { x.type = QuestionType.parse(v); })}>
              <SelectTrigger data-field="type" aria-invalid={!!errors.type} className="w-full text-paper"><SelectValue /></SelectTrigger>
              <SelectContent>
                {QuestionType.options.map((type) => <SelectItem key={type} disabled={final && type !== 'simple'} value={type}>{names[type]}<TypeIcon type={type} className="text-haze" /></SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <Button variant="secondary" size="bar" onClick={() => { reveal(false); show(true); }}>{m.ed_preview()}</Button>
        </div>
        <Problem texts={[...errors.price ?? [], ...errors.type ?? []]} />
        {q.type.startsWith('secret') && <div className="grid gap-3">
          <Field title={m.ed_real_theme()} value={q.theme ?? ''} set={(v) => set((x) => { x.theme = v; })} />
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-primary" checked={q.selectionMode === 'any'} onChange={(e) => set((x) => {
              x.selectionMode = e.target.checked ? 'any' : 'exceptCurrent';
            })} />{m.ed_keep()}</label>
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-primary" checked={!!q.priceRange} onChange={(e) => set((x) => {
              x.priceRange = e.target.checked ? { min: q.price, max: q.price, step: 0 } : undefined;
            })} />{m.ed_range()}</label>
          </div>
          {q.priceRange && <div className="flex flex-wrap gap-3" tabIndex={-1} data-field="priceRange">
            {(['min', 'max', 'step'] as const).map((key, i) => <label key={key} className="grid w-24 gap-1.5 text-[13px] text-haze">
              {[m.ed_minimum(), m.ed_maximum(), m.ed_step()][i]}
              <Input type="number" className="text-paper" value={q.priceRange?.[key] ?? ''} onChange={(e) => set((x) => {
                if (x.priceRange) x.priceRange[key] = e.target.value ? Number(e.target.value) : null;
              })} /></label>)}
          </div>}
          <Problem texts={errors.priceRange} />
        </div>}
        <Blocks title={m.ed_question()} field="content" error={errors.content} id={id} items={q.content} attach={attach} apply={(fn) => set((x) => fn(x.content))} />
      </div>
      <div className="grid min-w-0 gap-4">
        <Lines title={m.ed_answers()} field="answers" error={errors.answers} value={q.answers} set={(v) => set((x) => { x.answers = v; })} />
        <Blocks title={m.ed_reveal()} field="answerContent" error={errors.answerContent} id={id} items={q.answerContent} attach={attach} apply={(fn) => set((x) => fn(x.answerContent))} />
        <details className="rounded-lg bg-bar">
          <summary className="cursor-pointer rounded-lg p-3 text-[13px] font-semibold text-haze outline-none select-none hover:text-paper focus-visible:ring-2 focus-visible:ring-primary">
            {[m.ed_more(), ...filled].join(' · ')}
          </summary>
          <div className="grid gap-4 px-3 pb-3">
            <Lines title={m.ed_wrong()} value={q.wrongAnswers} set={(v) => set((x) => { x.wrongAnswers = v; })} />
            <Field title={m.ed_note()} value={q.comment ?? ''} set={(v) => set((x) => { x.comment = v; })} />
            <Lines title={m.ed_authors()} value={q.authors} set={(v) => set((x) => { x.authors = v; })} />
            <Lines title={m.ed_sources()} value={q.sources} set={(v) => set((x) => { x.sources = v; })} />
          </div>
        </details>
      </div>
    </div>
    <Panel title={answer ? m.play_correct_answer() : m.ed_question()} open={preview} onOpenChange={show}
      footer={<Button onClick={() => reveal(!answer)}>{answer ? m.ed_question() : m.ed_reveal()}</Button>}>
      <div className="grid min-h-60 content-center gap-5 rounded-xl bg-ink p-6 text-center text-[32px] wrap-anywhere">
        {answer && q.answers.filter((a) => a.trim()).map((a, i) => <p key={i} className="font-semibold">{a}</p>)}
        {(answer ? q.answerContent : q.content).map((item, i) => item.kind === 'text'
          ? <StageText key={i} fit replic={item.placement === 'replic'}>{item.text}</StageText>
          : <Asset key={item.src + i} id={id} item={item} />)}
      </div>
    </Panel>
  </div>;
}
