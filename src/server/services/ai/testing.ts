import { MockLanguageModelV4 } from 'ai/test';

/** Подменная модель: отвечает строками по очереди (последней — дальше всегда), функция может подождать или упасть. */
export function mockModel(...replies: (string | (() => Promise<string>))[]) {
  let call = 0;
  return new MockLanguageModelV4({
    doGenerate: async ({ abortSignal }) => {
      const reply = replies[Math.min(call++, replies.length - 1)] ?? '';
      return {
        content: [{ type: 'text', text: typeof reply === 'string' ? reply : await orAborted(reply(), abortSignal) }],
        finishReason: { unified: 'stop', raw: undefined },
        usage: {
          inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 20, text: 20, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
}

/** Как `fetch`: отмена обрывает ожидание. */
function orAborted(reply: Promise<string>, signal: AbortSignal | undefined): Promise<string> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    signal?.addEventListener('abort', () => reject(signal.reason as Error));
    reply.then(resolve, reject);
  });
}

/** Всё, что модель получила в запросе номер `index`, одной строкой. */
export const promptOf = (model: MockLanguageModelV4, index = 0) => JSON.stringify(model.doGenerateCalls[index]?.prompt);
