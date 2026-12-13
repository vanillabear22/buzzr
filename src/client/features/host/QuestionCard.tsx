import type { HostPhaseView, HostView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { AnswerBlock } from './AnswerBlock.tsx';
import { ContentList } from './ContentList.tsx';
import { questionTypeLabel } from './format.ts';

export type QuestionPhase = Extract<HostPhaseView, { kind: 'question' }>;
type FinalPhase = Extract<HostPhaseView, { kind: 'final' }>;

/** Номер вопроса в раунде: сыгранные ячейки + текущая. */
function counter(board: QuestionPhase['board']): { n: number; total: number } {
  const cells = board.themes.flatMap((theme) => theme.cells);
  return { n: cells.filter((cell) => cell.played).length + 1, total: cells.length };
}

const pill = 'rounded-md bg-muted px-2 py-[3px] text-xs font-medium whitespace-nowrap text-haze';

/** Вопрос для ведущего (HostQuestionCard): тема, цена, тип, контент и ответ, который видит только он. */
export function QuestionCard({ view, phase }: { view: HostView; phase: QuestionPhase | FinalPhase }) {
  const final = phase.kind === 'final';
  return (
    <article className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto rounded-xl bg-stage p-7">
      <header className="flex flex-wrap items-center gap-2.5">
        <h2 className={pill}>{phase.themeName}</h2>
        <span className="font-title text-[15px] font-bold">{final ? m.host_final_price() : phase.price}</span>
        <span className={pill}>{final ? m.host_final_kind() : questionTypeLabel(phase.type)}</span>
        <span className="flex-1" />
        {!final && <span className="text-xs text-haze">{m.host_card_counter(counter(phase.board))}</span>}
      </header>
      <section aria-label={m.host_question_section()} className="flex-1">
        <ContentList items={phase.content} packId={view.pack?.id} />
      </section>
      <AnswerBlock answers={phase.answers} wrongAnswers={final ? [] : phase.wrongAnswers} comment={phase.comment} sources={final ? [] : phase.sources}>
        {phase.answerContent.length > 0 && (
          <ContentList items={phase.answerContent} packId={view.pack?.id} />
        )}
      </AnswerBlock>
    </article>
  );
}
