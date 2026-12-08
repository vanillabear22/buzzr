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

/** Правильный ответ для ведущего: ответы, неверные варианты, комментарий, источники. Пустые строки отбрасываются. */
export function AnswerBlock({ answers, wrongAnswers = [], comment, sources = [], children }: AnswerBlockProps) {
  const shownAnswers = nonEmpty(answers);
  const shownWrong = nonEmpty(wrongAnswers);
  const shownSources = nonEmpty(sources);
  const shownComment = comment?.trim();
  return (
    <section aria-label={m.host_answer_section()} className="flex flex-col gap-2 rounded-md border border-border p-3">
      <h3 className="text-sm font-medium text-muted-foreground">{m.host_answer_title()}</h3>
      {shownAnswers.length > 0 ? (
        <ul className="flex flex-col gap-0.5">
          {shownAnswers.map((answer) => (
            <li key={answer} className="text-xl font-semibold leading-snug">
              {answer}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{m.host_answer_missing()}</p>
      )}
      {children}
      {shownWrong.length > 0 && (
        <p className="text-sm">
          <span className="text-muted-foreground">{m.host_answer_wrong_label()}</span>
          {shownWrong.join('; ')}
        </p>
      )}
      {shownComment && (
        <p className="text-sm">
          <span className="text-muted-foreground">{m.host_answer_comment_label()}</span>
          {shownComment}
        </p>
      )}
      {shownSources.length > 0 && (
        <p className="wrap-break-word text-xs text-muted-foreground">{m.host_answer_sources({ list: shownSources.join('; ') })}</p>
      )}
    </section>
  );
}
