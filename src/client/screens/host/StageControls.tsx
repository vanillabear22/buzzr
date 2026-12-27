import { Check, X } from 'lucide-react';
import { useState } from 'react';
import type { FinalStepKind, HostView, PlayerPublic, StepKind } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { formatScore } from '@/lib/format';
import { cn } from '@/lib/utils';
import { finalNextState, firstUnjudged, HOTKEY_ARIA, HOTKEY_LABELS } from '@/features/host/hotkeys';
import { Bar, MainButton } from '@/features/host/HostSpecial';
import { useSpace } from '@/features/host/use-space';
import { QuestionCard } from '@/features/host/QuestionCard';
import { StepTimer } from '@/features/host/StepTimer';
import { Button } from '@/ui/button';
import { Kbd } from '@/ui/kbd';
import { PlayerAvatar } from '@/ui/player-avatar';

type Run = (intent: HostIntent) => Promise<boolean>;
/** Есть — карточка вопроса закрыта, открыть её. */
type OpenCard = (() => void) | undefined;
type FinalPhase = Extract<HostView['phase'], { kind: 'final' }>;
type Entry = FinalPhase['entries'][number];

const row = 'flex min-h-[52px] items-center gap-3 rounded-[10px] bg-bar px-4 py-3';
const current = 'bg-[#2F2950] shadow-[inset_0_0_0_2px_var(--color-primary)]';
const names = (players: readonly (PlayerPublic | undefined)[]) => players.map((p) => p?.name ?? m.common_player_fallback()).join(', ');

function Verdict({ correct }: { correct: boolean }) {
  const Icon = correct ? Check : X;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[13px]', correct ? 'text-paper' : 'text-destructive')}>
      <Icon aria-hidden="true" strokeWidth={2.6} className="size-4" />
      {correct ? m.common_correct().toLowerCase() : m.common_wrong().toLowerCase()}
    </span>
  );
}

/** Вердикт участнику на проверке: «Верно» / «Неверно», вынесенный можно сменить. `judging` — к нему относятся Y и N. */
function JudgeControls({ entry, judging, busy, run }: { entry: Pick<Entry, 'playerId' | 'verdict'>; judging: boolean; busy: boolean; run: Run }) {
  const { playerId, verdict } = entry;
  if (verdict !== null) {
    return (
      <>
        <Verdict correct={verdict} />
        <Button type="button" variant="ghost" size="bar" disabled={busy} className="text-haze"
          onClick={() => void run({ type: 'groupJudge', playerId, correct: !verdict })}>
          {m.common_change()}
        </Button>
      </>
    );
  }
  return [true, false].map((correct) => (
    <Button key={String(correct)} type="button" disabled={busy} variant={correct && judging ? 'default' : 'secondary'}
      aria-keyshortcuts={judging ? HOTKEY_ARIA[correct ? 'correct' : 'wrong'] : undefined}
      size="bar"
      className={cn(!correct && 'text-destructive')}
      onClick={(event) => {
        event.currentTarget.blur();
        void run({ type: 'groupJudge', playerId, correct });
      }}>
      {correct ? m.common_correct() : m.common_wrong()}
      {judging && <Kbd>{HOTKEY_LABELS[correct ? 'correct' : 'wrong']()}</Kbd>}
    </Button>
  ));
}

/** Вычёркивание на пульте (Fin-Host-Strike): ведущий выбирает тему за того, чей ход, и вычёркивает пробелом. */
function RemovePanel({ view, phase, busy, run }: { view: HostView; phase: FinalPhase; busy: boolean; run: Run }) {
  const [selected, setSelected] = useState<number | null>(null);
  const remover = view.players.find((p) => p.id === phase.removerId);
  const theme = phase.themes.find((t) => t.index === selected && !t.removed);
  const submit = theme ? () => void run({ type: 'removeTheme', themeIndex: theme.index }) : null;
  useSpace(busy ? null : submit);
  return (
    <>
      <section className="flex shrink-0 flex-col gap-2 rounded-xl bg-stage px-6 py-5">
        <header className="mb-1.5 flex items-center gap-3">
          {remover && <PlayerAvatar name={remover.name} color={remover.color} className="size-7 text-xs" />}
          <h2 className="text-base font-semibold">{m.host_final_remover({ name: remover?.name ?? m.common_player_fallback() })}</h2>
          <span className="flex-1" />
          {phase.timer && <StepTimer timer={phase.timer} label={m.host_final_timer()} />}
        </header>
        <ul aria-label={m.common_final_themes()} className="flex flex-col gap-2">
          {phase.themes.map((t) => (
            <li key={t.index}>
              {t.removed ? (
                <p className={cn(row, 'text-[15px] text-haze line-through')}>
                  {t.name}
                  <span className="sr-only"> {m.game_theme_removed_sr()}</span>
                </p>
              ) : (
                <button type="button" aria-pressed={selected === t.index} disabled={busy} onClick={() => setSelected(t.index)}
                  className={cn(row, 'w-full text-left text-[15px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50', selected === t.index && current)}>
                  {t.name}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
      <span className="flex-1" />
      <Bar title={theme ? m.host_final_selected({ theme: theme.name }) : m.host_final_pick_theme()} hint={m.host_final_remove_hint()}>
        {submit && <MainButton busy={busy} onClick={submit}>{m.host_final_remove_action({ theme: theme?.name ?? '' })}</MainButton>}
      </Bar>
    </>
  );
}

/** Строка участника: что ведущий видит на шаге ставок, ответов, проверки и раскрытия. */
function EntryRow({ step, shown, closed, entry, player, judgeId, index, busy, run }: {
  step: FinalStepKind;
  /** Сколько участников уже раскрыто. */
  shown: number;
  /** Карточка закрыта (автоведущий): ответов и ставок нераскрытых участников не видно. */
  closed: boolean;
  entry: Entry; player: PlayerPublic | undefined; judgeId: string | null; index: number; busy: boolean; run: Run;
}) {
  const stake = entry.stake === null ? '—' : formatScore(entry.stake);
  const answer = entry.answer || m.common_no_answer();
  const revealed = index < shown;
  const next = step === 'reveal' && index === shown;
  const judging = step === 'judge' && entry.playerId === judgeId;
  const waiting = <span className="text-[13px] text-haze">{m.common_waiting()}</span>;
  const reason = entry.reason && <span className="ml-4 min-w-0 text-[13px] text-haze wrap-anywhere">{entry.reason}</span>;
  let body: React.ReactNode;
  if (closed && !revealed) {
    const done = step === 'stake' ? entry.stake !== null : step === 'answer' ? entry.answer !== null : null;
    body = (
      <>
        <span className="flex-1" />
        {done !== null && (done ? <span className="text-[13px] text-haze">{m.common_submitted()}</span> : waiting)}
        {step === 'judge' && <JudgeControls entry={entry} judging={judging} busy={busy} run={run} />}
        {step === 'reveal' && <span className="text-xs text-haze">{next ? m.host_final_next() : m.host_final_hidden()}</span>}
      </>
    );
  } else if (step === 'stake') {
    body = (
      <>
        {entry.limit !== null && <span className="text-[13px] text-haze">{m.host_final_limit({ limit: formatScore(entry.limit) })}</span>}
        <span className="flex-1" />
        {entry.stake === null ? waiting : (
          <>
            <span className="text-[13px] text-haze">{m.common_submitted()}</span>
            <span className="ml-3 font-mono text-base font-semibold">{stake}</span>
          </>
        )}
      </>
    );
  } else if (step === 'answer') {
    body = (
      <>
        {entry.answer !== null && <span className="min-w-0 text-[15px] wrap-anywhere">{answer}</span>}
        <span className="flex-1" />
        {entry.answer === null ? waiting : entry.stake !== null && (
          <>
            <span className="text-[13px] text-haze">{m.common_stake().toLowerCase()}</span>
            <span className="ml-2 font-mono text-sm">{stake}</span>
          </>
        )}
      </>
    );
  } else if (step === 'reveal' && !revealed) {
    body = (
      <>
        <span className="min-w-0 text-[15px] text-haze wrap-anywhere">{answer} · {m.common_stake_value({ stake })}</span>
        {reason}
        <span className="flex-1" />
        {entry.verdict !== null && <Verdict correct={entry.verdict} />}
        <span className="ml-3.5 text-xs text-haze">{next ? m.host_final_next() : m.host_final_hidden()}</span>
      </>
    );
  } else {
    // проверка и раскрытые: ответ, ставка, вердикт; у раскрытых — счёт до и после
    const delta = entry.verdict ? entry.stake ?? 0 : -(entry.stake ?? 0);
    const score = player?.score ?? 0;
    body = (
      <>
        <span className="min-w-0 text-[15px] wrap-anywhere">{answer}</span>
        {entry.stake !== null && <span className="ml-4 font-mono text-[13px] whitespace-nowrap text-haze">{m.common_stake_value({ stake })}</span>}
        {reason}
        <span className="flex-1" />
        {step === 'judge' ? <JudgeControls entry={entry} judging={judging} busy={busy} run={run} /> : (
          <>
            <Verdict correct={entry.verdict === true} />
            {entry.stake !== null && <span className="ml-3.5 font-mono text-sm">{formatScore(score - delta)} → {formatScore(score)}</span>}
          </>
        )}
      </>
    );
  }
  return (
    <li className={cn(row, (judging || next) && current)}>
      {player && <PlayerAvatar name={player.name} color={player.color} className="size-7 text-xs" />}
      <span className="w-[60px] shrink-0 truncate font-semibold">{player?.name ?? m.common_player_fallback()}</span>
      {body}
    </li>
  );
}

/** Ставки, ответы, проверка и раскрытие на пульте (Fin-Host-Bets … Fin-Host-Reveal-Last). */
function StepPanel({ view, phase, busy, run, onOpenCard }: { view: HostView; phase: FinalPhase; busy: boolean; run: Run; onOpenCard: OpenCard }) {
  const byId = (id: string | null | undefined) => view.players.find((p) => p.id === id);
  const step = phase.step.kind;
  const judgeId = step === 'judge' ? firstUnjudged(phase.entries) : null;
  const next = finalNextState(phase);
  const missing = (key: 'stake' | 'answer') => names(phase.entries.filter((e) => e[key] === null).map((e) => byId(e.playerId)));
  const unjudged = names(phase.entries.filter((e) => e.verdict === null).map((e) => byId(e.playerId)));
  const all = phase.revealed.length >= phase.participants.length;
  const following = byId(phase.participants[phase.revealed.length])?.name ?? m.common_player_fallback();

  const title = {
    stake: m.host_final_stakes_title(),
    answer: m.host_final_answers_title(),
    judge: m.host_final_judge_title(),
    reveal: all ? m.host_final_revealed_all() : m.host_final_reveal_title(),
    remove: '',
  }[step];
  const bar = step === 'stake'
    ? { title: m.host_final_wait_stakes({ names: missing('stake') }), hint: m.host_final_wait_stakes_hint(), action: m.host_final_open_question() }
    : step === 'answer'
      ? { title: m.host_final_wait_answers({ names: missing('answer') }), hint: m.host_final_wait_answers_hint(), action: m.host_final_to_judge() }
      : step === 'judge'
        ? next.enabled
          ? { title: m.host_final_judged(), hint: m.host_final_first({ name: following }), action: next.label }
          : { title: m.host_final_blocked(), hint: m.host_final_no_verdicts({ names: unjudged }), action: next.label }
        : all
          ? { title: m.host_final_all_revealed(), hint: m.host_final_results_hint(), action: next.label }
          : { title: m.host_final_revealed_count({ done: phase.revealed.length, total: phase.participants.length }), hint: m.host_final_following({ name: following }), action: next.label };

  return (
    <>
      <QuestionCard phase={phase} onOpen={onOpenCard} />
      <section className="flex shrink-0 flex-col gap-2 rounded-xl bg-stage px-6 py-5">
        <header className="mb-1 flex items-center gap-2.5">
          <h2 className="text-[13px] font-semibold text-haze">{title}</h2>
          <span className="flex-1" />
          {phase.timer && <StepTimer timer={phase.timer} label={m.host_final_timer()} />}
        </header>
        <ul aria-label={m.common_player_answers()} className="flex flex-col gap-2">
          {phase.entries.map((entry, index) => (
            <EntryRow key={entry.playerId} step={step} shown={phase.revealed.length} closed={onOpenCard !== undefined} entry={entry} player={byId(entry.playerId)} judgeId={judgeId}
              index={index} busy={busy} run={run} />
          ))}
        </ul>
      </section>
      <Bar title={bar.title} hint={bar.hint}>
        <MainButton busy={busy || !next.visible || !next.enabled} onClick={() => void run({ type: 'next' })}>{bar.action}</MainButton>
      </Bar>
    </>
  );
}

/** Какому шагу финала соответствует шаг группового вопроса: строки участников у них общие. */
const GROUP_STEPS: Partial<Record<StepKind, FinalStepKind>> = {
  groupStake: 'stake', groupAnswer: 'answer', groupJudge: 'judge', groupReveal: 'reveal', reveal: 'reveal',
};

/** Участники группового вопроса: ставки, ответы, вердикты на проверке, раскрытие. Главное действие — в панели шага. */
function GroupPanel({ view, phase, step, closed, busy, run }: {
  view: HostView; phase: Extract<HostView['phase'], { kind: 'question' }>; step: FinalStepKind; closed: boolean; busy: boolean; run: Run;
}) {
  return (
    <section className="shrink-0 rounded-xl bg-stage px-6 py-5">
      <ul aria-label={m.common_player_answers()} className="flex flex-col gap-2">
        {phase.entries.map((entry, index) => (
          <EntryRow key={entry.playerId} step={step} shown={phase.results.length} closed={closed} entry={entry} player={view.players.find((p) => p.id === entry.playerId)}
            judgeId={step === 'judge' ? firstUnjudged(phase.entries) : null} index={index} busy={busy} run={run} />
        ))}
      </ul>
    </section>
  );
}

/** Письменные ответы на пульте. Финал: вычёркивание тем или карточка вопроса со списком участников и панелью шага. */
export function StageControls({ view, run, busy, onOpenCard }: { view: HostView; run: Run; busy: boolean; onOpenCard: OpenCard }) {
  const { phase } = view;
  if (phase.kind === 'question') {
    const step = GROUP_STEPS[phase.step.kind];
    // без итогов ответ показан, не дожидаясь ответов игроков
    const empty = phase.step.kind === 'reveal' && phase.results.length === 0;
    return phase.group && step && !empty ? <GroupPanel view={view} phase={phase} step={step} closed={onOpenCard !== undefined} busy={busy} run={run} /> : null;
  }
  if (phase.kind !== 'final') return null;
  return phase.step.kind === 'remove'
    ? <RemovePanel key={phase.removerId} view={view} phase={phase} busy={busy} run={run} />
    : <StepPanel view={view} phase={phase} busy={busy} run={run} onOpenCard={onOpenCard} />;
}
