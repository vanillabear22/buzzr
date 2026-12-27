import type { HostPhaseView } from '../../../shared/game/index.ts';
import { Check } from 'lucide-react';
import { m } from '@/i18n';
import { questionTypeLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { AnswerBlock } from './AnswerBlock.tsx';
import { ContentList } from './ContentList.tsx';

export type QuestionPhase = Extract<HostPhaseView, { kind: 'question' }>;
type FinalPhase = Extract<HostPhaseView, { kind: 'final' }>;

/** Номер вопроса в раунде: сыгранные ячейки + текущая. */
function counter(board: QuestionPhase['board']): { n: number; total: number } {
  const cells = board.themes.flatMap((theme) => theme.cells);
  return { n: cells.filter((cell) => cell.played).length + 1, total: cells.length };
}

const pill = 'rounded-md bg-muted px-2 py-[3px] text-xs font-medium whitespace-nowrap text-haze';

/**
 * Вопрос для ведущего (HostQuestionCard): тема, цена, тип, контент и ответ, который видит только он.
 * `onOpen` — карточка закрыта (автоведущий): вместо вопроса и ответов кнопка.
 */
export function QuestionCard({ phase, onOpen }: { phase: QuestionPhase | FinalPhase; onOpen?: (() => void) | undefined }) {
  const final = phase.kind === 'final';
  return (
    <article className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto rounded-xl bg-stage p-7">
      <header className="flex flex-wrap items-center gap-2.5">
        <h2 className={pill}>{phase.themeName}</h2>
        <span className="font-title text-[15px] font-bold">{final ? m.common_stake().toLowerCase() : phase.price}</span>
        <span className={pill}>{final ? m.common_final().toLowerCase() : questionTypeLabel(phase.type)}</span>
        <span className="flex-1" />
        {!final && <span className="text-xs text-haze">{m.common_question_position(counter(phase.board)).toLowerCase()}</span>}
      </header>
      {onOpen ? (
        <div className="flex flex-1 items-center justify-center">
          <Button type="button" variant="secondary" size="main" onClick={onOpen}>{m.host_card_open()}</Button>
        </div>
      ) : <>
      <section aria-label={m.common_question()} className="flex-1">
        <ContentList items={phase.content} frames={final ? null : phase.frames} />
        {phase.options.length > 0 && (
          <ul aria-label={m.common_options()} className="mt-5 grid grid-cols-2 gap-2">
            {phase.options.map(({ label, item, correct }) => (
              <li key={label} className={cn('flex min-w-0 items-center gap-3 rounded-[10px] bg-bar px-4 py-2.5', correct && 'ring-2 ring-emerald-400 ring-inset')}>
                <span className="font-title text-[15px] font-bold text-haze">{label}</span>
                <span className="min-w-0 flex-1 text-[15px] font-medium wrap-anywhere">
                  {item.kind === 'text' ? item.text : <img src={item.url} alt={m.host_content_image_alt()} loading="lazy" className="max-h-24 max-w-full rounded-md object-contain" />}
                </span>
                {correct && <Check role="img" aria-label={m.common_correct_answer()} strokeWidth={2.6} className="size-4 shrink-0 text-emerald-400" />}
              </li>
            ))}
          </ul>
        )}
      </section>
      <AnswerBlock answers={phase.answers} wrongAnswers={final ? [] : phase.wrongAnswers} comment={phase.comment} sources={final ? [] : phase.sources}>
        {phase.answerContent.length > 0 && (
          <ContentList items={phase.answerContent} />
        )}
      </AnswerBlock>
      </>}
    </article>
  );
}
