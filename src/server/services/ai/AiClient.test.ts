import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { AiConfig } from '../../storage/AiConfigRepository.ts';
import { AiClient, AiError, createModel, type AiClientDeps } from './AiClient.ts';
import type { AiCall } from './AiLog.ts';
import { mockModel, promptOf } from './testing.ts';

const KEY = 'sk-secret';
const GOOD = '{"reason":"да","correct":true}';
const schema = z.object({ reason: z.string(), correct: z.boolean() });

function client(deps: Pick<AiClientDeps, 'model'> & Partial<AiClientDeps>) {
  const calls: AiCall[] = [];
  const logger = { warn: vi.fn() };
  const ai = new AiClient({ apiKey: KEY, log: { write: (call) => void calls.push(call) }, logger, retryPauseMs: 1, ...deps });
  const ask = (signal = new AbortController().signal, totalMs = 5000) =>
    ai.ask({ purpose: 'judge', game: 'g', schema, instructions: 'правила', messages: [{ role: 'user', content: 'вопрос' }], signal, totalMs });
  return { ai, ask, calls, logger };
}
const codeOf = (promise: Promise<unknown>) => promise.then(() => 'ok', (error: unknown) => (error instanceof AiError ? error.code : String(error)));

describe('AiClient с подменной моделью', () => {
  it('ответ проверен схемой и записан в журнал', async () => {
    const model = mockModel(`\`\`\`json\n${GOOD}\n\`\`\``);
    const { ask, calls } = client({ model });
    expect(await ask()).toEqual({ reason: 'да', correct: true });
    expect(calls).toMatchObject([{ game: 'g', purpose: 'judge', outcome: 'ok', inputTokens: 10, outputTokens: 20, messages: [{ role: 'system', content: 'правила' }, { content: 'вопрос' }] }]);
    expect(calls[0]).not.toHaveProperty('cost');
  });

  it('неверный JSON, затем верный: второй запрос видит прошлый ответ и ошибку', async () => {
    const model = mockModel('{"correct":"да"}', GOOD);
    const { ask, calls } = client({ model });
    expect(await ask()).toMatchObject({ correct: true });
    expect(promptOf(model, 1)).toContain('Ответ не подошёл');
    expect(calls).toMatchObject([{ outcome: 'ai_bad_response', response: '{"correct":"да"}' }, { outcome: 'ok' }]);
  });

  it('два неверных ответа подряд — ошибка, третьей попытки нет', async () => {
    const model = mockModel('не JSON');
    const { ask } = client({ model });
    expect(await codeOf(ask())).toBe('ai_bad_response');
    expect(model.doGenerateCalls).toHaveLength(2);
  });

  it('модель не отвечает: попытка обрывается по времени, общий срок не превышен', async () => {
    const { ask, calls } = client({ model: mockModel(() => new Promise(() => {})), attemptMs: 20 });
    expect(await codeOf(ask())).toBe('ai_unreachable');
    expect(calls).toHaveLength(2);
    const short = client({ model: mockModel(() => new Promise(() => {})) });
    expect(await codeOf(short.ask(undefined, 30))).toBe('ai_unreachable');
    expect(short.calls).toHaveLength(1);
  });

  it('отмена не повторяется и ошибкой сервиса не считается', async () => {
    const abort = new AbortController();
    const model = mockModel(() => new Promise(() => {}));
    const { ask, calls, logger } = client({ model });
    const result = codeOf(ask(abort.signal));
    await vi.waitFor(() => expect(model.doGenerateCalls).toHaveLength(1));
    abort.abort();
    expect(await result).toContain('AbortError');
    expect(calls).toMatchObject([{ outcome: 'cancelled' }]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('модель не подключена', async () => {
    const { ai, ask, calls } = client({ model: null });
    expect(ai.ready).toBe(false);
    expect(await codeOf(ask())).toBe('ai_not_configured');
    expect(calls).toEqual([]);
  });
});

describe('AiClient с HTTP-сервером', () => {
  const servers: ReturnType<typeof createServer>[] = [];
  afterEach(() => { for (const server of servers.splice(0)) { server.closeAllConnections(); server.close(); } });

  /** Локальный сервис: `answers` — по одному на запрос, последний повторяется. */
  async function service(answers: ((req: IncomingMessage, res: ServerResponse) => void)[], config: Partial<AiConfig> = {}) {
    const requests: { headers: IncomingMessage['headers']; url: string | undefined; body: Record<string, unknown> }[] = [];
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => { body += chunk.toString(); });
      req.on('end', () => {
        requests.push({ headers: req.headers, url: req.url, body: JSON.parse(body) as Record<string, unknown> });
        answers[Math.min(requests.length, answers.length) - 1]?.(req, res);
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    return { requests, ...client({ model: createModel({ baseUrl, apiKey: KEY, model: 'm', extraBody: {}, jsonMode: true, ...config }) }) };
  }
  const status = (code: number, text = `плохой ключ ${KEY}`) => (_req: IncomingMessage, res: ServerResponse) =>
    void res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: text } }));
  const reply = (content: string, usage = {}) => (_req: IncomingMessage, res: ServerResponse) =>
    void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 7, completion_tokens: 3, ...usage },
    }));

  it.each([
    [401, 'ai_unauthorized', 1], [403, 'ai_unauthorized', 1], [404, 'ai_model_not_found', 1],
    [400, 'ai_bad_response', 1], [429, 'ai_rate_limited', 2], [503, 'ai_unreachable', 2],
  ])('%i → %s, запросов: %i; ключа нет ни в логе, ни в журнале', async (code, expected, count) => {
    const { ask, requests, logger, calls } = await service([status(code)]);
    const error: unknown = await ask().catch((e: unknown) => e);
    expect(error).toMatchObject({ code: expected });
    expect(requests).toHaveLength(count);
    expect(requests[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ code: expected, status: code }), expect.any(String));
    expect(JSON.stringify([logger.warn.mock.calls, calls, error, String(error)])).not.toContain(KEY);
  });

  it('обрыв связи повторяется, затем верный ответ; стоимость от сервиса — в журнале', async () => {
    const { ask, calls } = await service([(req) => req.socket.destroy(), reply(GOOD, { cost: 0.002 })]);
    expect(await ask()).toMatchObject({ correct: true });
    expect(calls).toMatchObject([{ outcome: 'ai_unreachable' }, { outcome: 'ok', inputTokens: 7, outputTokens: 3, cost: 0.002 }]);
  });

  it('дополнительные параметры уходят, служебные поля перекрыть нельзя', async () => {
    const extraBody = { thinking: { type: 'disabled' }, temperature: 0, model: 'другая', messages: [], tools: [{}], response_format: { type: 'text' }, stream: true };
    const { ask, requests } = await service([reply(GOOD)], { extraBody });
    await ask();
    expect(requests[0]).toMatchObject({ url: '/v1/chat/completions', body: { thinking: { type: 'disabled' }, temperature: 0, model: 'm', response_format: { type: 'json_object' } } });
    expect(requests[0]?.body['messages']).toHaveLength(2);
    expect(requests[0]?.body).not.toHaveProperty('tools');
    expect(requests[0]?.body).not.toHaveProperty('stream');
  });

  it('без JSON-режима и без ключа', async () => {
    const { ask, requests } = await service([reply(GOOD)], { jsonMode: false, apiKey: undefined });
    await ask();
    expect(requests[0]?.body).not.toHaveProperty('response_format');
    expect(requests[0]?.headers).not.toHaveProperty('authorization');
  });
});
