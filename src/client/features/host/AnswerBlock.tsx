import type { ReactNode } from 'react';

import { m } from '@/i18n';

function nonEmpty(list: readonly string[]): string[] {
  return list.map((item) => item.trim()).filter((item) => item !== '');
}

interface AnswerBlockProps {
  answers: readonly string[];
  wrongAnswers?: readonly string[];
  comment?: string | null;
  sources?: readonly string[];
  /** Медиа ответа и прочее, что идёт после списка ответов. */
  children?: ReactNode;
}

/** Правильный ответ для ведущего: ответы, комментарий, неверные варианты, источники. Пустые строки отбрасываются. */
export function AnswerBlock({ answers, wrongAnswers = [], comment, sources = [], children }: AnswerBlockProps) {
  const shownAnswers = nonEmpty(answers);
  const shownWrong = nonEmpty(wrongAnswers);
  const shownSources = nonEmpty(sources);
  const shownComment = comment?.trim();
  return (
    <section aria-label={m.host_answer_section()} className="flex shrink-0 flex-col gap-1 rounded-[10px] bg-bar px-4 py-3.5">
      <h3 className="text-xs text-haze">{m.host_answer_title()}</h3>
      {shownAnswers.length > 0 ? (
        <ul className="flex flex-col gap-0.5">
          {shownAnswers.map((answer) => (
            <li key={answer} className="text-lg leading-snug font-semibold">
              {answer}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-haze">{m.host_answer_missing()}</p>
      )}
      {children}
      {shownComment && (
        <p className="text-[13px] text-haze">
          {m.host_answer_comment_label()}
          {shownComment}
        </p>
      )}
      {shownWrong.length > 0 && (
        <p className="text-[13px] text-haze">
          {m.host_answer_wrong_label()}
          {shownWrong.join(', ')}
        </p>
      )}
      {shownSources.length > 0 && (
        <p className="text-[13px] wrap-break-word text-haze">{m.host_answer_sources({ list: shownSources.join('; ') })}</p>
      )}
    </section>
  );
}
