import { z } from 'zod';
import { judgeMessages, JUDGE_INSTRUCTIONS, Verdict } from '../../src/server/services/ai/judge-prompt.ts';
import { callStats, evalClient } from '../client.ts';
import cases from './cases.json' with { type: 'json' };

/** Точность судьи на размеченных примерах. По одному запросу за раз: бесплатные ключи ограничены по частоте, а задержка честнее. */
const Case = z.strictObject({
  name: z.string(), theme: z.string(), question: z.string(), answers: z.array(z.string()), playerAnswer: z.string(), correct: z.boolean(),
  media: z.array(z.enum(['image', 'audio', 'video'])).default([]),
});

const { ai, calls, model } = evalClient();
const items = z.array(Case).parse(cases);
const count = { ok: 0, falseRight: 0, falseWrong: 0, failed: 0 };

console.log(`Модель: ${model}, примеров: ${items.length}\n`);
for (const { name, theme, question, answers, playerAnswer, correct, media } of items) {
  const messages = judgeMessages({
    theme, answer: playerAnswer,
    question: {
      price: 100, type: 'simple', answers, wrongAnswers: [], answerContent: [], authors: [], sources: [],
      content: [{ kind: 'text', text: question, placement: 'screen' }, ...media.map((kind) => ({ kind, src: '', placement: 'screen' as const, waitForFinish: false }))],
    },
  });
  try {
    const verdict = await ai.ask({ purpose: 'judge', game: 'eval', schema: Verdict, instructions: JUDGE_INSTRUCTIONS, messages, signal: new AbortController().signal, totalMs: 21_000 });
    if (verdict.correct === correct) count.ok++;
    else {
      count[verdict.correct ? 'falseRight' : 'falseWrong']++;
      console.log(`✗ ${name}: «${playerAnswer}» при ответе «${answers.join(', ')}» — ${verdict.correct ? 'засчитано' : 'не засчитано'}: ${verdict.reason}`);
    }
  } catch (error) {
    count.failed++;
    console.log(`✗ ${name}: вердикта нет (${error instanceof Error ? error.message : String(error)})`);
  }
}
console.log(`\nВерно: ${count.ok} из ${items.length}, ложных «верно»: ${count.falseRight}, ложных «неверно»: ${count.falseWrong}, без вердикта: ${count.failed}`);
console.log(callStats(calls));
