import { z } from 'zod';
import { AiClient, createModel } from '../src/server/services/ai/AiClient.ts';
import type { AiCall } from '../src/server/services/ai/AiLog.ts';

/** Модель для прогона — из переменных окружения, а не из `data/ai.json`: проверяют часто не ту, с которой играют. */
const Env = z.object({
  BUZZR_AI_BASE_URL: z.url({ protocol: /^https?$/ }),
  BUZZR_AI_KEY: z.string().optional(),
  BUZZR_AI_MODEL: z.string().min(1),
  /** JSON: дополнительные параметры запроса. */
  BUZZR_AI_EXTRA: z.string().default('{}').transform((text) => z.record(z.string(), z.unknown()).parse(JSON.parse(text))),
  BUZZR_AI_JSON_MODE: z.enum(['0', '1']).default('1'),
});

export function evalClient() {
  const env = Env.safeParse(process.env);
  if (!env.success) {
    console.error(`Подключение к модели задаётся переменными окружения (см. evals/README.md):\n${z.prettifyError(env.error)}`);
    process.exit(1);
  }
  const { BUZZR_AI_BASE_URL: baseUrl, BUZZR_AI_KEY: apiKey, BUZZR_AI_MODEL: model, BUZZR_AI_EXTRA: extraBody, BUZZR_AI_JSON_MODE: jsonMode } = env.data;
  const calls: AiCall[] = [];
  const ai = new AiClient({
    model: createModel({ baseUrl, model, extraBody, jsonMode: jsonMode === '1', ...(apiKey && { apiKey }) }), apiKey,
    log: { write: (call) => void calls.push(call) },
    logger: { warn: (details) => console.warn('  сбой вызова:', JSON.stringify(details)) },
  });
  return { ai, calls, model };
}

/** Общие числа прогона: вызовы, неверный JSON, токены, задержка. */
export function callStats(calls: readonly AiCall[]): string {
  const ms = calls.map((call) => call.ms).sort((a, b) => a - b);
  const percentile = (p: number) => ms[Math.min(ms.length - 1, Math.ceil(p * ms.length) - 1)] ?? 0;
  const sum = (pick: (call: AiCall) => number | null | undefined) => calls.reduce((total, call) => total + (pick(call) ?? 0), 0);
  const failed = (outcome: string) => calls.filter((call) => call.outcome === outcome).length;
  const cost = sum((call) => call.cost);
  return [
    `Вызовов: ${calls.length}, неверный JSON: ${failed('ai_bad_response')}, другие сбои: ${calls.length - failed('ok') - failed('ai_bad_response')}`,
    `Токены: запрос ${sum((call) => call.inputTokens)}, ответ ${sum((call) => call.outputTokens)}${cost > 0 ? `, стоимость ${cost.toFixed(4)}` : ''}`,
    `Задержка вызова: p50 ${percentile(0.5)} мс, p95 ${percentile(0.95)} мс`,
  ].join('\n');
}
