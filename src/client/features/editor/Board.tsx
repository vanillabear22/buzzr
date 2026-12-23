import { useState } from 'react';
import { m } from '@/i18n';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { Section } from '@/ui/section';
import { newQuestion, tempKey, type Round, type Theme, type Cell } from './use-draft.ts';
import { names } from './names.ts';
import { Question, type Attach } from './Question.tsx';
import type { PackDraft } from '../../../shared/pack/draft.ts';

export type Selection = [number, number, number];
type Node = Round | Theme | Cell;
function duplicate(node: Node): Node {
  const copy = structuredClone(node);
  copy.id = tempKey();
  if ('themes' in copy) copy.themes = copy.themes.map((t) => duplicate(t) as Theme);
  if ('questions' in copy) copy.questions = copy.questions.map((q) => duplicate(q) as Cell);
  return copy;
}

function Tools({ index, group, list, patch, fixed = false }: {
  index: number; group: string; list: Node[]; patch: (fn: (nodes: Node[]) => void) => void; fixed?: boolean;
}) {
  const [drag, setDrag] = useState(false);
  const tail = list.at(-1);
  const last = list.length - 1 - Number(!!tail && 'kind' in tail && tail.kind === 'final');
  function move(from: number, to: number) {
    if (fixed || from === to || !list[from] || from > last || to < 0 || to > last) return;
    patch((nodes) => { nodes.splice(to, 0, ...nodes.splice(from, 1)); });
  }
  return <div className={'flex items-center rounded-md ' + (drag ? 'bg-primary/25' : '')}
    draggable={!fixed} onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData('text/plain', group + ':' + index); }}
    onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
    onDrop={(e) => {
      e.preventDefault(); setDrag(false);
      const [source, n] = e.dataTransfer.getData('text/plain').split(':');
      if (source === group) move(Number(n), index);
    }}>
    {!fixed && <>
      <span className="cursor-grab px-1 text-haze" title={m.ed_drag()}>⠿</span>
      <Button variant="ghost" size="icon-xs" disabled={index === 0} aria-label={m.ed_up()} title={m.ed_up()} onClick={() => move(index, index - 1)}>‹</Button>
      <Button variant="ghost" size="icon-xs" disabled={index >= last} aria-label={m.ed_down()} title={m.ed_down()} onClick={() => move(index, index + 1)}>›</Button>
      <Button variant="ghost" size="icon-xs" aria-label={m.ed_duplicate()} title={m.ed_duplicate()} onClick={() => patch((nodes) => {
        nodes.splice(index + 1, 0, duplicate(nodes[index]!));
      })}>⧉</Button>
    </>}
    <Button variant="ghost" size="icon-xs" aria-label={m.packs_delete()} title={m.packs_delete()} onClick={() => {
      if (window.confirm(m.ed_delete_item())) patch((nodes) => nodes.splice(index, 1));
    }}>×</Button>
  </div>;
}

export function Board({ id, draft, change, selection, select, invalid, attach }: {
  id: string; draft: PackDraft; change: (fn: (d: PackDraft) => void) => void; selection: Selection;
  select: (v: Selection) => void; invalid: Set<string>; attach: Attach;
}) {
  const [ri, ti, qi] = selection;
  const r = draft.rounds[ri];
  const theme = r?.themes[ti];
  const q = theme?.questions[qi];
  const final = r?.kind === 'final';
  const hasFinal = draft.rounds.some((x) => x.kind === 'final');
  function addRound(kind: Round['kind']) {
    const index = kind === 'final' ? draft.rounds.length : Math.max(0, draft.rounds.length - Number(hasFinal));
    const name = kind === 'final' ? m.ed_final() : m.ed_round() + ' ' + (index + 1);
    change((d) => d.rounds.splice(index, 0, { id: tempKey(), name, kind, themes: [] }));
    select([index, -1, -1]);
  }
  function update(fn: (round: Round) => void) { change((d) => fn(d.rounds[ri]!)); }
  return <>
    <div className="flex flex-wrap items-center gap-2" data-field="rounds" tabIndex={-1}>
      {draft.rounds.map((round, i) => <div key={i} className="flex items-center rounded-lg bg-stage p-1">
        <Button variant={ri === i ? 'default' : 'ghost'} size="sm" onClick={() => select([i, -1, -1])}>
          {round.name || m.ed_round()}
        </Button>
        <Tools group="round" index={i} list={draft.rounds} fixed={round.kind === 'final'}
          patch={(fn) => { change((d) => fn(d.rounds)); select([0, -1, -1]); }} />
      </div>)}
      <Button variant="secondary" size="bar" onClick={() => addRound('standard')}>+ {m.ed_round()}</Button>
      {!hasFinal && <Button variant="secondary" size="bar" onClick={() => addRound('final')}>+ {m.ed_final()}</Button>}
    </div>
    {!draft.rounds.length && <div className="flex flex-col items-center gap-4 rounded-xl bg-stage p-5">
      <div className="flex w-full flex-col items-center gap-4 rounded-[10px] bg-bar px-5 py-12 text-center">
        <h2 className="font-title text-lg font-bold">{m.ed_start()}</h2>
        <Button size="main" onClick={() => addRound('standard')}>{m.ed_add_round()}</Button>
      </div>
    </div>}
    {r && <div className={'grid items-start gap-4 ' + (q ? 'lg:grid-cols-[minmax(0,1fr)_minmax(380px,40%)]' : '')}>
      <Section title={m.ed_round()} className="min-w-0 gap-4" data-node={r.id}>
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-60 font-semibold" aria-label={m.ed_round()} data-field="name" value={r.name}
            onChange={(e) => update((x) => { x.name = e.target.value; })} />
          {final && ri !== draft.rounds.length - 1 && <Button variant="secondary" size="bar" onClick={() => {
            change((d) => d.rounds.push(...d.rounds.splice(ri, 1)));
            select([draft.rounds.length - 1, ti, qi]);
          }}>{m.ed_move_final()}</Button>}
          {final && <Button variant="secondary" size="bar" data-field="kind" onClick={() => update((x) => { x.kind = 'standard'; })}>{m.ed_convert()}</Button>}
        </div>
        <div className="space-y-3 overflow-x-auto pb-2" tabIndex={-1} data-field="themes">
          {r.themes.map((t, i) => <div key={i} className="flex min-w-max items-stretch gap-2" data-node={t.id}>
            <div className="w-44 rounded-lg bg-ink p-2">
              <Input aria-label={m.ed_theme()} placeholder={m.ed_theme()} data-field="name" value={t.name}
                onChange={(e) => update((x) => { x.themes[i]!.name = e.target.value; })} />
              <Tools group="themes" list={r.themes} index={i} patch={(fn) => { update((x) => fn(x.themes)); select([ri, -1, -1]); }} />
            </div>
            <div className="flex gap-2" data-field="questions" tabIndex={-1}>
              {t.questions.map((cell, j) => {
                const empty = !cell.content.some((b) => b.kind !== 'text' || b.text.trim()) && cell.type !== 'secretNoQuestion';
                return <div key={j} className={'grid rounded-lg bg-muted p-1 ' + (i === ti && j === qi ? 'ring-2 ring-inset ring-primary' : '')}>
                  <Button variant="ghost" className="h-full font-title text-primary" title={names[cell.type]} aria-label={names[cell.type] + ' ' + (cell.price ?? '—') + ' · ' + (empty ? m.ed_blank() : invalid.has(cell.id) ? m.ed_fix() : m.ed_done())}
                    onClick={() => select([ri, i, j])}>
                    {empty ? '○' : invalid.has(cell.id) ? '!' : '✓'} {final ? m.ed_question() : cell.price ?? '—'}
                  </Button>
                  <Tools group={t.id} list={t.questions} fixed={final} index={j}
                    patch={(fn) => { update((x) => fn(x.themes[i]!.questions)); select([ri, -1, -1]); }} />
                </div>;
              })}
              {(!final || !t.questions.length) && <Button variant="ghost" className="h-full border border-dashed border-haze/40"
                aria-label={m.ed_add_question()} onClick={() => {
                  update((x) => x.themes[i]!.questions.push(newQuestion(final ? 0 : (t.questions.length + 1) * 100)));
                  select([ri, i, t.questions.length]);
                }}>＋</Button>}
            </div>
          </div>)}
        </div>
        <Button variant="secondary" size="bar" className="self-start" onClick={() => {
          update((x) => x.themes.push({ name: '', id: tempKey(), questions: final ? [newQuestion(0)] : [] }));
          select([ri, r.themes.length, final ? 0 : -1]);
        }}>+ {m.ed_add_theme()}</Button>
        <p className="text-[13px] text-haze">{m.ed_legend()}</p>
      </Section>
      {q && <Section data-node={q.id} className="min-w-0 gap-4" title={theme?.name || m.ed_question()}
        aside={<Button size="bar" variant="ghost" className="text-haze" onClick={() => select([ri, -1, -1])}>{m.ed_close()}</Button>}>
        <Question key={selection.join('-')} id={id} q={q} final={final} attach={attach}
          set={(fn) => update((x) => fn(x.themes[ti]!.questions[qi]!))} />
      </Section>}
    </div>}
  </>;
}
