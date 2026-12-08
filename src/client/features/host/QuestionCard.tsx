import type { AwaitRevealReason, HostPhaseView, HostView, StepKind } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { Badge } from '@/ui/badge';
import { Card, CardContent } from '@/ui/card';
import { formatScore } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PlayerName } from '@/ui/player-dot';
import { AnswerBlock } from './AnswerBlock.tsx';
import { BuzzList } from './BuzzList.tsx';
import { ContentList } from './ContentList.tsx';
import { questionTypeLabel } from './format.ts';
import { StepTimer } from './StepTimer.tsx';

export type QuestionPhase = Extract<HostPhaseView, { kind: 'question' }>;

const STEPS: readonly { kind: StepKind; label: () => string }[] = [
  { kind: 'reading', label: () => m.host_step_reading() },
  { kind: 'open', label: () => m.host_step_open() },
  { kind: 'answering', label: () => m.host_step_answering() },
  { kind: 'awaitReveal', label: () => m.host_step_await_reveal() },
  { kind: 'reveal', label: () => m.host_step_reveal() },
];

const AWAIT_REASON: Record<AwaitRevealReason, () => string> = {
  noBuzz: () => m.host_status_await_no_buzz(),
  allWrong: () => m.host_status_await_all_wrong(),
  correct: () => m.host_status_await_correct(),
  wrong: () => m.host_status_await_wrong(),
};

function StepLine({ kind }: { kind: StepKind }) {
  const current = STEPS.findIndex((step) => step.kind === kind);
  return (
    <ol aria-label={m.host_step_list_label()} className="flex flex-wrap gap-1.5 text-xs">
      {STEPS.map((step, index) => (
        <li
          key={step.kind}
          aria-current={index === current ? 'step' : undefined}
          className={cn(
            'rounded-full border px-2.5 py-0.5',
            index === current ? 'border-foreground bg-accent font-medium text-foreground' : 'border-border text-muted-foreground',
          )}
        >
          {step.label()}
        </li>
      ))}
    </ol>
  );
}

/** Вопрос для ведущего: контент, ответ с комментарием, шаг, таймер и нажатия. Ответ виден всегда. */
export function QuestionCard({ view, phase }: { view: HostView; phase: QuestionPhase }) {
  const answeringPlayer = view.players.find((player) => player.id === phase.answeringId);
  const kind = phase.step.kind;
  const answerOnScreen = kind === 'reveal' && phase.questionType !== 'secretNoQuestion';

  return (
    <Card className="gap-4 py-4">
      <CardContent className="flex flex-col gap-4 px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-base font-semibold">{phase.themeName}</h2>
          <span className="font-mono text-base tabular-nums">{formatScore(phase.price)}</span>
          <Badge variant="outline">{questionTypeLabel(phase.type)}</Badge>
        </div>

        <div className="flex flex-col gap-2 rounded-md border border-border bg-background/40 p-3">
          {phase.type === 'simple' && <StepLine kind={kind} />}
          <p role="status" className="text-lg font-semibold">
            {kind === 'reading' && m.host_status_reading()}
            {kind === 'open' && m.host_status_open()}
            {kind === 'stake' && m.host_status_stake()}
            {kind === 'secretGive' && m.host_status_secret_give()}
            {kind === 'secretPrice' && m.host_status_secret_price()}
            {kind === 'answering' && (
              <span className="inline-flex items-center gap-2">
                {m.host_status_answering()} <PlayerName withDot player={answeringPlayer} className="text-muted-foreground" />
              </span>
            )}
            {kind === 'awaitReveal' && (phase.step.reason ? AWAIT_REASON[phase.step.reason]() : m.host_step_await_reveal())}
            {kind === 'reveal' && m.host_status_reveal()}
          </p>
          {kind === 'awaitReveal' && <p className="text-sm text-muted-foreground">{m.host_await_hint()}</p>}
          {phase.timer && (
            <StepTimer timer={phase.timer} label={kind === 'stake' ? m.host_timer_stake() : kind === 'answering' ? m.host_timer_answering() : m.host_timer_buzz()} />
          )}
        </div>

        <section aria-label={m.host_question_section()} className="flex flex-col gap-1">
          <h3 className="text-sm font-medium text-muted-foreground">{m.host_question_section()}</h3>
          <ContentList items={phase.content} packId={view.pack?.id} mediaContext={answerOnScreen ? null : view.mediaContext} />
        </section>

        <AnswerBlock answers={phase.answers} wrongAnswers={phase.wrongAnswers} comment={phase.comment} sources={phase.sources}>
          {phase.answerContent.length > 0 && (
            <ContentList items={phase.answerContent} packId={view.pack?.id} mediaContext={answerOnScreen ? view.mediaContext : null} />
          )}
        </AnswerBlock>

        <BuzzList
          buzzes={phase.buzzes}
          falseStarts={phase.falseStarts}
          excluded={phase.excluded}
          answeringId={phase.answeringId}
          players={view.players}
          waiting={kind === 'open'}
        />
      </CardContent>
    </Card>
  );
}
