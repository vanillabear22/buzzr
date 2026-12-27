import { setTimeout as sleep } from 'node:timers/promises';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { APICallError, extractJsonMiddleware, generateText, NoObjectGeneratedError, Output, wrapLanguageModel, type LanguageModelUsage, type ModelMessage } from 'ai';
import type { z } from 'zod';
import type { AiConfig } from '../../storage/AiConfigRepository.ts';
import type { AiCall, AiLog } from './AiLog.ts';

type Model = Parameters<typeof wrapLanguageModel>[0]['model'];

type AiErrorCode = 'ai_not_configured' | 'ai_unreachable' | 'ai_unauthorized' | 'ai_model_not_found' | 'ai_rate_limited' | 'ai_bad_response';

/** Вызов не удался. Текст сервиса сюда не попадает: он только в логе сервера. */
export class AiError extends Error {
  readonly code: AiErrorCode;

  constructor(code: AiErrorCode) {
    super(code);
    this.name = 'AiError';
    this.code = code;
  }
}

/** Эти поля запроса задаёт приложение, `extraBody` их не меняет. */
const OWN_FIELDS = ['model', 'messages', 'tools', 'tool_choice', 'response_format', 'stream'];

export function createModel({ baseUrl, apiKey, model, extraBody, jsonMode }: AiConfig): Model {
  const extra = Object.fromEntries(Object.entries(extraBody).filter(([key]) => !OWN_FIELDS.includes(key)));
  const provider = createOpenAICompatible({
    name: 'buzzr',
    baseURL: baseUrl,
    ...(apiKey !== undefined && { apiKey }),
    transformRequestBody: ({ response_format, ...body }) => ({ ...body, ...(jsonMode && { response_format }), ...extra }),
  });
  return provider(model);
}

export interface AiClientDeps {
  /** `null` — модель не подключена. */
  model: Model | null;
  /** Убирается из текстов сервиса перед записью в лог: некоторые возвращают его в ошибке. */
  apiKey?: string | undefined;
  log: Pick<AiLog, 'write'>;
  logger: { warn(obj: object, msg: string): void };
  attemptMs?: number;
  retryPauseMs?: number;
}

export interface AiRequest<T> {
  purpose: AiCall['purpose'];
  game: string;
  schema: z.ZodType<T>;
  instructions: string;
  messages: ModelMessage[];
  signal: AbortSignal;
  /** На всё вместе с повтором. */
  totalMs: number;
  /** `false` — повторять только неверный JSON: ответ после паузы уже не нужен, а лимит сервиса пригодится судье. */
  retryFailed?: boolean;
}

/** Вызов модели с ответом в JSON: проверка схемой, не больше двух попыток, журнал. */
export class AiClient {
  constructor(private readonly deps: AiClientDeps) {}

  get ready(): boolean {
    return this.deps.model !== null;
  }

  /** Бросает `AiError`, а после отмены через `signal` — её причину. */
  async ask<T>(request: AiRequest<T>): Promise<T> {
    const { signal, totalMs, retryFailed = true } = request;
    const deadline = Date.now() + totalMs;
    let { messages } = request;
    for (let attempt = 1; ; attempt++) {
      const result = await this.attempt(request, messages, Math.min(this.deps.attemptMs ?? 10_000, deadline - Date.now()));
      if (result.ok) return result.output;
      signal.throwIfAborted();
      const { error, retry } = result;
      const badAnswer = error.code === 'ai_bad_response';
      if (attempt === 2 || !retry || !(badAnswer || retryFailed)) throw error;
      if (badAnswer) messages = [...messages, ...(result.correction ?? [])];
      else await sleep(this.deps.retryPauseMs ?? 1000, undefined, { signal });
      if (Date.now() >= deadline) throw error;
    }
  }

  private async attempt<T>({ purpose, game, schema, instructions, signal }: AiRequest<T>, messages: ModelMessage[], timeoutMs: number) {
    const { model, log } = this.deps;
    if (!model) return { ok: false as const, error: new AiError('ai_not_configured'), retry: false };
    const at = Date.now();
    const write = (outcome: string, response: string | null, usage?: LanguageModelUsage) => {
      const cost = usage?.raw?.['cost'];
      log.write({
        at, game, purpose, model: model.modelId, messages: [{ role: 'system', content: instructions }, ...messages], response,
        inputTokens: usage?.inputTokens ?? null, outputTokens: usage?.outputTokens ?? null,
        ...(typeof cost === 'number' && { cost }), ms: Date.now() - at, outcome,
      });
    };
    try {
      const { output, text, usage } = await generateText({
        // часть моделей заворачивает JSON в ```
        model: wrapLanguageModel({ model, middleware: extractJsonMiddleware() }),
        output: Output.object({ schema }),
        instructions,
        messages,
        maxRetries: 0,
        abortSignal: AbortSignal.any([signal, AbortSignal.timeout(Math.max(1, timeoutMs))]),
        // SDK каждый раз предупреждает, что схема не ушла сервису: она описана в промпте
        onWarning: () => {},
      });
      write('ok', text, usage);
      return { ok: true as const, output };
    } catch (cause) {
      const failure = describe(cause);
      const badText = NoObjectGeneratedError.isInstance(cause) ? cause.text ?? null : null;
      write(signal.aborted ? 'cancelled' : failure.error.code, badText, NoObjectGeneratedError.isInstance(cause) ? cause.usage : undefined);
      if (!signal.aborted) this.warn(purpose, failure.error.code, cause);
      return { ok: false as const, ...failure };
    }
  }

  private warn(purpose: string, code: AiErrorCode, cause: unknown): void {
    const { apiKey, logger } = this.deps;
    const detail = APICallError.isInstance(cause) ? cause.responseBody ?? cause.message : cause instanceof Error ? cause.message : String(cause);
    logger.warn({
      purpose, code, status: APICallError.isInstance(cause) ? cause.statusCode : undefined,
      detail: (apiKey ? detail.replaceAll(apiKey, '***') : detail).slice(0, 500),
    }, 'ai call failed');
  }
}

/** Код ошибки и стоит ли пробовать ещё раз; `correction` — что дописать в разговор после неверного ответа. */
function describe(cause: unknown): { error: AiError; retry: boolean; correction?: ModelMessage[] } {
  const failure = (code: AiErrorCode, retry: boolean) => ({ error: new AiError(code), retry });
  if (APICallError.isInstance(cause)) {
    const { statusCode } = cause;
    if (statusCode === 401 || statusCode === 403) return failure('ai_unauthorized', false);
    if (statusCode === 404) return failure('ai_model_not_found', false);
    if (statusCode === 429) return failure('ai_rate_limited', true);
    if (statusCode === undefined || statusCode >= 500) return failure('ai_unreachable', true);
    // остальные 4xx: сервису не подошёл сам запрос, второй раз он ответит так же; 2xx — тело не разобралось
    return failure('ai_bad_response', statusCode < 300);
  }
  if (NoObjectGeneratedError.isInstance(cause)) {
    const reason = cause.cause instanceof Error ? cause.cause.message : cause.message;
    return {
      ...failure('ai_bad_response', true),
      correction: [
        ...(cause.text ? [{ role: 'assistant' as const, content: cause.text }] : []),
        { role: 'user', content: `Ответ не подошёл: ${reason.slice(0, 1000)}\nПришли только JSON нужного формата, без пояснений.` },
      ],
    };
  }
  // вышло время попытки (`AbortSignal.timeout`) или оборвалась сеть
  if (cause instanceof Error && (cause.name === 'TimeoutError' || cause.name === 'AbortError')) return failure('ai_unreachable', true);
  return failure('ai_bad_response', true);
}
