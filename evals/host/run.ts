import { z } from 'zod';
import type { HostContext } from '../../src/shared/game/index.ts';
import { HOST_INSTRUCTIONS, HOST_TEXT_MAX_LENGTH, hostMessages, HostReply, messageLine } from '../../src/server/services/ai/host-prompt.ts';
import { callStats, evalClient } from '../client.ts';
import cases from './cases.json' with { type: 'json' };

/** Фразы ведущего в разных ситуациях: печатает ответы, оценивает их человек. */
const Case = z.strictObject({
  name: z.string(),
  event: z.string().optional(),
  messages: z.array(z.tuple([z.string(), z.string()])).default([]),
  /** Имя → отношение и причина; остальные — 0. */
  attitudes: z.record(z.string(), z.tuple([z.number(), z.string()])).default({}),
  addressee: z.string().optional(),
  screen: z.object({ step: z.literal('finished') }).optional(),
});

const SCORES = { Дима: 300, Маша: 700, Олег: -200 };
const BOARD: HostContext['screen'] = {
  step: 'board', round: 'Путешествия', turn: 'Маша',
  board: [{ theme: 'Столицы', prices: [200, 300, 500] }, { theme: 'Реки', prices: [100, 400] }, { theme: 'Кухни мира', prices: [100, 200, 300] }],
};
const LAST: HostContext['lastAnswers'] = [
  { player: 'Маша', theme: 'Реки', price: 200, question: 'Какая река течёт через Париж?', correctAnswers: ['Сена'], answer: 'Сена', correct: true, points: 200 },
  { player: 'Олег', theme: 'Реки', price: 300, question: 'Самая длинная река Европы?', correctAnswers: ['Волга'], answer: 'Дунай', correct: false, points: -300 },
];

const { ai, calls, model } = evalClient();
const items = z.array(Case).parse(cases);
console.log(`Модель: ${model}, ситуаций: ${items.length}`);
for (const { name, event, messages, attitudes, addressee, screen = BOARD } of items) {
  const context: HostContext = {
    screen, lastAnswers: LAST,
    players: Object.entries(SCORES).map(([player, score]) => ({ name: player, score, online: true, attitude: attitudes[player]?.[0] ?? 0, attitudeNote: attitudes[player]?.[1] ?? '' })),
  };
  const news = [...(event ? [event] : []), ...messages.map(([player, text]) => messageLine(player, text))].join('\n');
  console.log(`\n## ${name}\n${news}`);
  try {
    const reply = await ai.ask({
      purpose: 'host', game: 'eval', schema: HostReply, instructions: HOST_INSTRUCTIONS, messages: hostMessages([], context, news, addressee ?? null),
      signal: new AbortController().signal, totalMs: 8000, retryFailed: false,
    });
    console.log(`→ ${reply.text || '(промолчал)'}`);
    for (const { player, value, note } of reply.attitudes) console.log(`  ${player}: ${value}, ${note}`);
    const problems = [
      ...(reply.text.length > HOST_TEXT_MAX_LENGTH ? [`фраза длиннее ${HOST_TEXT_MAX_LENGTH}: ${reply.text.length}`] : []),
      ...(reply.text && !/[а-яё]/i.test(reply.text) ? ['не по-русски'] : []),
      ...reply.attitudes.filter(({ player }) => !Object.hasOwn(SCORES, player)).map(({ player }) => `незнакомое имя ${player}`),
    ];
    if (problems.length > 0) console.log(`  ✗ ${problems.join(', ')}`);
  } catch (error) {
    console.log(`→ ответа нет (${error instanceof Error ? error.message : String(error)})`);
  }
}
console.log(`\n${callStats(calls)}`);
