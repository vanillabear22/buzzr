import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Trash2 } from 'lucide-react';
import { m } from '@/i18n';
import { cn } from '@/lib/utils';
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

type Patch = (fn: (nodes: Node[]) => void) => void;
/** Последний индекс, куда можно переместить: финал всегда остаётся в конце. */
function lastMovable(list: Node[]) {
  const tail = list.at(-1);
  return list.length - 1 - Number(!!tail && 'kind' in tail && tail.kind === 'final');
}
function move(list: Node[], patch: Patch, from: number, to: number) {
  const last = lastMovable(list);
  if (from === to || !list[from] || from > last || to < 0 || to > last) return false;
  patch((nodes) => { nodes.splice(to, 0, ...nodes.splice(from, 1)); });
  return true;
}

/** Карточка, которую можно перетащить внутри своей группы; клавиатурная замена — кнопки в панели выделенного. */
function Draggable({ group, index, list, patch, moved, fixed = false, className, children }: {
  group: string; index: number; list: Node[]; patch: Patch; moved: (to: number) => void;
  fixed?: boolean; className?: string; children: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  if (fixed) return <div className={className}>{children}</div>;
  return <div className={cn(className, over && 'ring-2 ring-primary/60')} draggable
    onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData('text/plain', group + ':' + index); }}
    onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
    onDrop={(e) => {
      e.preventDefault(); setOver(false);
      const [source, n] = e.dataTransfer.getData('text/plain').split(':');
      if (source === group && move(list, patch, Number(n), index)) moved(index);
    }}>{children}</div>;
}

/** Действия выделенного элемента: сдвиг, копия, удаление. */
function Actions({ index, list, patch, moved, removed, fixed = false, vertical = false }: {
  index: number; list: Node[]; patch: Patch; moved: (to: number) => void; removed: () => void;
  fixed?: boolean; vertical?: boolean;
}) {
  const [Back, Forward] = vertical ? [ChevronUp, ChevronDown] : [ChevronLeft, ChevronRight];
  return <div className="flex items-center gap-0.5">
    {!fixed && <>
      <Button variant="ghost" size="icon-sm" className="text-haze" disabled={index === 0} aria-label={m.ed_up()} title={m.ed_up()}
        onClick={() => { if (move(list, patch, index, index - 1)) moved(index - 1); }}><Back /></Button>
      <Button variant="ghost" size="icon-sm" className="text-haze" disabled={index >= lastMovable(list)} aria-label={m.ed_down()} title={m.ed_down()}
        onClick={() => { if (move(list, patch, index, index + 1)) moved(index + 1); }}><Forward /></Button>
      <Button variant="ghost" size="icon-sm" className="text-haze" aria-label={m.ed_duplicate()} title={m.ed_duplicate()} onClick={() => {
        patch((nodes) => { nodes.splice(index + 1, 0, duplicate(nodes[index]!)); });
        moved(index + 1);
      }}><Copy /></Button>
    </>}
    <Button variant="ghost" size="icon-sm" className="text-haze hover:text-destructive" aria-label={m.packs_delete()} title={m.packs_delete()} onClick={() => {
      if (!window.confirm(m.ed_delete_item())) return;
      patch((nodes) => nodes.splice(index, 1));
      removed();
    }}><Trash2 /></Button>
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
  const rounds: Patch = (fn) => change((d) => fn(d.rounds));
  const themes: Patch = (fn) => update((x) => fn(x.themes));
  const questions = (i: number): Patch => (fn) => update((x) => fn(x.themes[i]!.questions));
  const close = <Button size="bar" variant="ghost" className="text-haze" onClick={() => select([ri, -1, -1])}>{m.ed_close()}</Button>;
  return <>
    <div className="flex flex-wrap items-center gap-2" data-field="rounds" tabIndex={-1}>
      {draft.rounds.map((round, i) => <Draggable key={i} group="round" index={i} list={draft.rounds} patch={rounds}
        moved={(to) => select([to, -1, -1])} fixed={round.kind === 'final'} className="rounded-lg">
        <Button variant={ri === i ? 'default' : 'secondary'} size="bar" onClick={() => select([i, -1, -1])}>
          {round.name || m.ed_round()}
        </Button>
      </Draggable>)}
      <Button variant="ghost" size="bar" className="text-haze" onClick={() => addRound('standard')}>+ {m.ed_round()}</Button>
      {!hasFinal && <Button variant="ghost" size="bar" className="text-haze" onClick={() => addRound('final')}>+ {m.ed_final()}</Button>}
    </div>
    {!draft.rounds.length && <div className="flex flex-col items-center gap-4 rounded-xl bg-stage p-5">
      <div className="flex w-full flex-col items-center gap-4 rounded-[10px] bg-bar px-5 py-12 text-center">
        <h2 className="font-title text-lg font-bold">{m.ed_start()}</h2>
        <Button size="main" onClick={() => addRound('standard')}>{m.ed_add_round()}</Button>
      </div>
    </div>}
    {r && <div className={'grid items-start gap-4 ' + (theme ? 'lg:grid-cols-[minmax(0,1fr)_minmax(380px,40%)]' : '')}>
      <Section title={m.ed_round()} className="min-w-0 gap-4" data-node={r.id} aside={
        <Actions index={ri} list={draft.rounds} patch={rounds} fixed={final}
          moved={(to) => select([to, -1, -1])} removed={() => select([0, -1, -1])} />
      }>
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-60 font-semibold" aria-label={m.ed_round()} data-field="name" value={r.name}
            onChange={(e) => update((x) => { x.name = e.target.value; })} />
          {final && ri !== draft.rounds.length - 1 && <Button variant="secondary" size="bar" onClick={() => {
            change((d) => d.rounds.push(...d.rounds.splice(ri, 1)));
            select([draft.rounds.length - 1, ti, qi]);
          }}>{m.ed_move_final()}</Button>}
          {final && <Button variant="secondary" size="bar" data-field="kind" onClick={() => update((x) => { x.kind = 'standard'; })}>{m.ed_convert()}</Button>}
        </div>
        <div className="space-y-2 overflow-x-auto p-0.5 pb-2" tabIndex={-1} data-field="themes">
          {r.themes.map((t, i) => <div key={i} className="flex min-w-max items-stretch gap-2" data-node={t.id}>
            <Draggable group="themes" index={i} list={r.themes} patch={themes} moved={(to) => select([ri, to, -1])} className="rounded-lg">
              <button type="button" onClick={() => select([ri, i, -1])}
                className={cn('h-full w-44 truncate rounded-lg bg-ink px-3 py-3 text-left font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary',
                  i === ti && qi < 0 && 'ring-2 ring-primary', !t.name && 'text-haze', invalid.has(t.id) && 'text-destructive')}>
                {t.name || m.ed_theme()}
              </button>
            </Draggable>
            <div className="flex gap-2" data-field="questions" tabIndex={-1}>
              {t.questions.map((cell, j) => {
                const empty = !cell.content.some((b) => b.kind !== 'text' || b.text.trim()) && cell.type !== 'secretNoQuestion';
                return <Draggable key={j} group={t.id} index={j} list={t.questions} patch={questions(i)} fixed={final}
                  moved={(to) => select([ri, i, to])} className="rounded-lg">
                  <Button variant="ghost" title={names[cell.type]}
                    className={cn('h-12 min-w-24 bg-muted font-title text-primary hover:bg-accent', i === ti && j === qi && 'ring-2 ring-inset ring-primary')}
                    aria-label={names[cell.type] + ' ' + (cell.price ?? '—') + ' · ' + (empty ? m.ed_blank() : invalid.has(cell.id) ? m.ed_fix() : m.ed_done())}
                    onClick={() => select([ri, i, j])}>
                    {empty ? '○' : invalid.has(cell.id) ? '!' : '✓'} {final ? m.ed_question() : cell.price ?? '—'}
                  </Button>
                </Draggable>;
              })}
              {(!final || !t.questions.length) && <Button variant="ghost" className="h-12 border border-dashed border-haze/40"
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
      {q ? <Section data-node={q.id} className="min-w-0 gap-4 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto"
        title={[theme.name || m.ed_theme(), !final && q.price].filter((x) => x != null && x !== false).join(' · ')}
        aside={<>
          <Actions index={qi} list={theme.questions} patch={questions(ti)} fixed={final}
            moved={(to) => select([ri, ti, to])} removed={() => select([ri, -1, -1])} />
          {close}
        </>}>
        <Question key={selection.join('-')} id={id} q={q} final={final} attach={attach}
          set={(fn) => update((x) => fn(x.themes[ti]!.questions[qi]!))} />
      </Section> : theme && <Section data-node={theme.id} className="min-w-0 gap-4 lg:sticky lg:top-0" title={m.ed_theme()}
        aside={<>
          <Actions index={ti} list={r.themes} patch={themes} vertical
            moved={(to) => select([ri, to, -1])} removed={() => select([ri, -1, -1])} />
          {close}
        </>}>
        <Input aria-label={m.ed_theme()} placeholder={m.ed_theme()} data-field="name" value={theme.name} autoFocus={!theme.name}
          onChange={(e) => update((x) => { x.themes[ti]!.name = e.target.value; })} />
      </Section>}
    </div>}
  </>;
}
