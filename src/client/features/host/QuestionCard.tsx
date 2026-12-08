import type { HostPhaseView, HostView, StepKind } from '../../../shared/game/index.ts';
import { Badge } from '@/ui/badge';
import { Card, CardContent } from '@/ui/card';
import { cn } from '@/lib/utils';
import { BuzzList } from './BuzzList.tsx';
import { ContentList } from './ContentList.tsx';
import { formatScore, questionTypeLabel } from './format.ts';
import { PlayerTag } from './PlayerTag.tsx';
import { StepTimer } from './StepTimer.tsx';

export type QuestionPhase = Extract<HostPhaseView, { kind: 'question' }>;

const STEPS: readonly { kind: StepKind; label: string }[] = [
  { kind: 'reading', label: 'Чтение' },
  { kind: 'open', label: 'Кнопки' },
  { kind: 'answering', label: 'Ответ' },
  { kind: 'reveal', label: 'Показ ответа' },
];

function StepLine({ kind }: { kind: StepKind }) {
  const current = STEPS.findIndex((step) => step.kind === kind);
  return (
    <ol aria-label="Шаги вопроса" className="flex flex-wrap gap-1.5 text-xs">
      {STEPS.map((step, index) => (
        <li
          key={step.kind}
          aria-current={index === current ? 'step' : undefined}
          className={cn(
            'rounded-full border px-2.5 py-0.5',
            index === current ? 'border-foreground bg-accent font-medium text-foreground' : 'border-border text-muted-foreground',
          )}
        >
          {step.label}
        </li>
      ))}
    </ol>
  );
}

function nonEmpty(list: readonly string[]): string[] {
  return list.map((item) => item.trim()).filter((item) => item !== '');
}

/** Вопрос для ведущего: контент, ответ с комментарием, шаг, таймер и нажатия. Ответ виден всегда. */
export function QuestionCard({ view, phase }: { view: HostView; phase: QuestionPhase }) {
  const answeringPlayer = view.players.find((player) => player.id === phase.answeringId);
  const kind = phase.step.kind;
  const answers = nonEmpty(phase.answers);
  const wrongAnswers = nonEmpty(phase.wrongAnswers);
  const sources = nonEmpty(phase.sources);
  const comment = phase.comment?.trim();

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
            {kind === 'reading' && 'Читаем вопрос'}
            {kind === 'open' && 'Кнопки открыты'}
            {kind === 'stake' && 'Торги'}
            {kind === 'secretGive' && 'Передача вопроса'}
            {kind === 'secretPrice' && 'Выбор цены'}
            {kind === 'answering' && (
              <span className="inline-flex items-center gap-2">
                Отвечает <PlayerTag player={answeringPlayer} />
              </span>
            )}
            {kind === 'reveal' && 'Ответ показан'}
          </p>
          {phase.timer && (
            <StepTimer timer={phase.timer} label={kind === 'stake' ? 'Время на ставку' : kind === 'answering' ? 'Время на ответ' : 'Время на нажатие'} />
          )}
        </div>

        <section aria-label="Вопрос" className="flex flex-col gap-1">
          <h3 className="text-sm font-medium text-muted-foreground">Вопрос</h3>
          <ContentList items={phase.content} packId={view.pack?.id} />
        </section>

        <section aria-label="Ответ" className="flex flex-col gap-2 rounded-md border border-border p-3">
          <h3 className="text-sm font-medium text-muted-foreground">Правильный ответ</h3>
          {answers.length > 0 ? (
            <ul className="flex flex-col gap-0.5">
              {answers.map((answer) => (
                <li key={answer} className="text-xl font-semibold leading-snug">
                  {answer}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">В пакете ответ не указан.</p>
          )}
          {phase.answerContent.length > 0 && <ContentList items={phase.answerContent} packId={view.pack?.id} />}
          {wrongAnswers.length > 0 && (
            <p className="text-sm">
              <span className="text-muted-foreground">Неверные ответы: </span>
              {wrongAnswers.join('; ')}
            </p>
          )}
          {comment && (
            <p className="text-sm">
              <span className="text-muted-foreground">Комментарий: </span>
              {comment}
            </p>
          )}
          {sources.length > 0 && (
            <p className="wrap-break-word text-xs text-muted-foreground">Источники: {sources.join('; ')}</p>
          )}
        </section>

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
