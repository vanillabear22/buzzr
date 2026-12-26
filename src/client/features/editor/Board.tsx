import { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine, ArrowUpToLine, Copy, Maximize2, Minimize2, Trash2, X } from 'lucide-react';
import { BarDivider } from '@/ui/app-bar';
import { Kbd } from '@/ui/kbd';
import { m } from '@/i18n';
import { questionTypeLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { ConfirmDialog } from '@/ui/confirm-dialog';
import { Input } from '@/ui/input';
import { Section } from '@/ui/section';
import { newQuestion, tempKey, type Round, type Theme, type Cell } from './use-draft.ts';
import { issueMap, type Issue } from './names.ts';
import { Problem, Question, type Attach } from './Question.tsx';
import { TypeIcon } from './TypeIcon.tsx';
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

/** Действия выделенного элемента: [сдвиг, копия] | [удаление]. Управление окном добавляет панель. */
function Actions({ index, list, patch, moved, removed, fixed = false, vertical = false }: {
  index: number; list: Node[]; patch: Patch; moved: (to: number) => void; removed: () => void;
  fixed?: boolean; vertical?: boolean;
}) {
  const [Back, Forward] = vertical ? [ArrowUpToLine, ArrowDownToLine] : [ArrowLeftToLine, ArrowRightToLine];
  const [back, forward] = vertical ? [m.ed_up(), m.ed_down()] : [m.ed_left(), m.ed_right()];
  const [confirm, setConfirm] = useState(false);
  return <div className="flex items-center gap-2">
    {!fixed && <>
      <div className="flex items-center gap-0.5">
        <Button variant="ghost" size="icon-sm" className="text-haze" disabled={index === 0} aria-label={back} title={back}
          onClick={() => { if (move(list, patch, index, index - 1)) moved(index - 1); }}><Back /></Button>
        <Button variant="ghost" size="icon-sm" className="text-haze" disabled={index >= lastMovable(list)} aria-label={forward} title={forward}
          onClick={() => { if (move(list, patch, index, index + 1)) moved(index + 1); }}><Forward /></Button>
        <Button variant="ghost" size="icon-sm" className="text-haze" aria-label={m.ed_duplicate()} title={m.ed_duplicate()} onClick={() => {
          patch((nodes) => { nodes.splice(index + 1, 0, duplicate(nodes[index]!)); });
          moved(index + 1);
        }}><Copy /></Button>
      </div>
      <BarDivider />
    </>}
    <Button variant="ghost" size="icon-sm" className="text-haze hover:text-destructive" aria-label={m.packs_delete()} title={m.packs_delete()} onClick={() => setConfirm(true)}><Trash2 /></Button>
    <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={m.ed_delete_item_title()} description={m.ed_delete_item_body()}
      action={m.packs_delete()} destructive onAction={() => {
        patch((nodes) => nodes.splice(index, 1));
        removed();
      }} />
  </div>;
}

export function Board({ id, draft, change, selection, select, issues, attach }: {
  id: string; draft: PackDraft; change: (fn: (d: PackDraft) => void) => void; selection: Selection;
  /** fresh — элемент только что создан: его ошибки молчат, пока автор не уйдёт с него. */
  select: (v: Selection, fresh?: boolean) => void; issues: Issue[]; attach: Attach;
}) {
  const problems = (nodeId: string | null) => issueMap(issues, nodeId);
  const invalid = new Set(issues.map((i) => i.nodeId));
  const [ri, ti, qi] = selection;
  const r = draft.rounds[ri];
  const theme = r?.themes[ti];
  const q = theme?.questions[qi];
  const final = r?.kind === 'final';
  const hasFinal = draft.rounds.some((x) => x.kind === 'final');
  function addRound(kind: Round['kind']) {
    const index = kind === 'final' ? draft.rounds.length : Math.max(0, draft.rounds.length - Number(hasFinal));
    const name = kind === 'final' ? m.common_final() : m.ed_round() + ' ' + (index + 1);
    change((d) => d.rounds.splice(index, 0, { id: tempKey(), name, kind, themes: [] }));
    select([index, -1, -1], true);
  }
  function update(fn: (round: Round) => void) { change((d) => fn(d.rounds[ri]!)); }
  const rounds: Patch = (fn) => change((d) => fn(d.rounds));
  const themes: Patch = (fn) => update((x) => fn(x.themes));
  const questions = (i: number): Patch => (fn) => update((x) => fn(x.themes[i]!.questions));
  const [wide, setWide] = useState(false);
  const open = !!theme;
  useEffect(() => {
    if (!open) return;
    // Диалоги Radix закрываются по Esc сами и помечают событие: тогда панель не трогаем.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) select([ri, -1, -1]); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, ri, select]);
  const close = <Button size="bar" variant="ghost" className="gap-2 px-2.5 text-haze" aria-label={m.common_close()} title={m.common_close()}
    onClick={() => select([ri, -1, -1])}><Kbd>Esc</Kbd><X /></Button>;
  return <>
    <div className="flex flex-wrap items-center gap-2" data-field="rounds" tabIndex={-1}>
      {draft.rounds.map((round, i) => <Draggable key={i} group="round" index={i} list={draft.rounds} patch={rounds}
        moved={(to) => select([to, -1, -1])} fixed={round.kind === 'final'} className="rounded-lg">
        <Button variant={ri === i ? 'default' : 'secondary'} size="bar" onClick={() => select([i, -1, -1])}>
          {round.name || m.ed_round()}
          {issues.some((x) => x.path[0] === 'rounds' && x.path[1] === i) && <>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-destructive" />
            <span className="sr-only">{m.ed_fix()}</span>
          </>}
        </Button>
      </Draggable>)}
      <Button variant="ghost" size="bar" className="text-haze" onClick={() => addRound('standard')}>+ {m.ed_round()}</Button>
      {!hasFinal && <Button variant="ghost" size="bar" className="text-haze" onClick={() => addRound('final')}>+ {m.common_final()}</Button>}
      <Problem texts={problems(null).rounds} />
    </div>
    {!draft.rounds.length && <div className="flex flex-col items-center gap-4 rounded-xl bg-stage p-5">
      <div className="flex w-full flex-col items-center gap-4 rounded-[10px] bg-bar px-5 py-12 text-center">
        <h2 className="font-title text-lg font-bold">{m.ed_start()}</h2>
        <Button size="main" onClick={() => addRound('standard')}>{m.ed_add_round()}</Button>
      </div>
    </div>}
    {r && <div className={'grid items-start gap-4 lg:min-h-0 lg:flex-1 lg:grid-rows-[minmax(0,1fr)] ' + (theme && !(q && wide) ? 'lg:grid-cols-[minmax(0,1fr)_minmax(380px,40%)]' : '')}>
      <Section hidden={!!q && wide} className="min-w-0 gap-4 lg:max-h-full lg:overflow-y-auto" data-node={r.id} title={
        <Input className="h-[34px] w-auto max-w-80 min-w-24 border-transparent bg-transparent field-sizing-content text-sm font-semibold text-paper hover:bg-muted dark:bg-transparent"
          aria-label={m.ed_round()} placeholder={m.ed_round()} data-field="name" value={r.name} aria-invalid={!!problems(r.id).name}
          onChange={(e) => update((x) => { x.name = e.target.value; })} />
      } aside={<>
        {final && ri !== draft.rounds.length - 1 && <Button variant="secondary" size="bar" onClick={() => {
          change((d) => d.rounds.push(...d.rounds.splice(ri, 1)));
          select([draft.rounds.length - 1, ti, qi]);
        }}>{m.ed_move_final()}</Button>}
        {final && <Button variant="secondary" size="bar" data-field="kind" onClick={() => update((x) => { x.kind = 'standard'; })}>{m.ed_convert()}</Button>}
        <Actions index={ri} list={draft.rounds} patch={rounds} fixed={final}
          moved={(to) => select([to, -1, -1])} removed={() => select([0, -1, -1])} />
      </>}>
        <Problem texts={Object.values(problems(r.id)).flat()} />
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
                  <Button variant="ghost" title={questionTypeLabel(cell.type) + (invalid.has(cell.id) ? ' · ' + (empty ? m.ed_blank() : m.ed_fix()) : '')}
                    className={cn('relative h-12 min-w-24 bg-muted font-title text-primary hover:bg-accent', i === ti && j === qi && 'ring-2 ring-inset ring-primary')}
                    aria-label={questionTypeLabel(cell.type) + ' ' + (cell.price ?? '—') + ' · ' + (empty ? m.ed_blank() : invalid.has(cell.id) ? m.ed_fix() : m.ed_done())}
                    onClick={() => select([ri, i, j])}>
                    {invalid.has(cell.id) && <span className="text-destructive">{empty ? '○' : '!'}</span>}
                    {final ? m.common_question() : cell.price ?? '—'}
                    <TypeIcon type={cell.type} className="absolute top-1 right-1 text-haze" />
                  </Button>
                </Draggable>;
              })}
              {(!final || !t.questions.length) && <Button variant="ghost" className="h-12 border border-dashed border-haze/40"
                aria-label={m.ed_add_question()} onClick={() => {
                  update((x) => x.themes[i]!.questions.push(newQuestion(final ? 0 : (t.questions.length + 1) * 100)));
                  select([ri, i, t.questions.length], true);
                }}>＋</Button>}
            </div>
          </div>)}
        </div>
        <Button variant="secondary" size="bar" className="self-start" onClick={() => {
          update((x) => x.themes.push({ name: '', id: tempKey(), questions: final ? [newQuestion(0)] : [] }));
          select([ri, r.themes.length, -1], true);
        }}>+ {m.ed_add_theme()}</Button>
      </Section>
      {q ? <Section data-node={q.id} className="min-w-0 gap-4 lg:max-h-full lg:overflow-y-auto"
        title={[theme.name || m.ed_theme(), !final && m.common_question_position({ n: qi + 1, total: theme.questions.length })].filter(Boolean).join(' · ')}
        aside={<>
          <Actions index={qi} list={theme.questions} patch={questions(ti)} fixed={final}
            moved={(to) => select([ri, ti, to])} removed={() => select([ri, -1, -1])} />
          <BarDivider />
          <Button size="icon-sm" variant="ghost" className="text-haze" aria-pressed={wide}
            aria-label={wide ? m.ed_collapse() : m.ed_expand()} title={wide ? m.ed_collapse() : m.ed_expand()}
            onClick={() => setWide(!wide)}>{wide ? <Minimize2 /> : <Maximize2 />}</Button>
          {close}
        </>}>
        <Question id={id} q={q} final={final} attach={attach} errors={problems(q.id)}
          set={(fn) => update((x) => fn(x.themes[ti]!.questions[qi]!))} />
      </Section> : theme && <Section data-node={theme.id} className="min-w-0 gap-4 lg:max-h-full lg:overflow-y-auto" title={m.ed_theme()}
        aside={<>
          <Actions index={ti} list={r.themes} patch={themes} vertical
            moved={(to) => select([ri, to, -1])} removed={() => select([ri, -1, -1])} />
          <BarDivider />
          {close}
        </>}>
        <Input aria-label={m.ed_theme()} placeholder={m.ed_theme()} data-field="name" value={theme.name} autoFocus={!theme.name}
          aria-invalid={!!problems(theme.id).name} onChange={(e) => update((x) => { x.themes[ti]!.name = e.target.value; })} />
        <Problem texts={Object.values(problems(theme.id)).flat()} />
      </Section>}
    </div>}
  </>;
}
