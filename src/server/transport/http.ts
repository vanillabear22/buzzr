import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { MediaPath } from '../../shared/pack/index.ts';
import {
  AppError,
  HOST_TOKEN_HEADER,
  HttpErrorBody,
  MAX_UPLOAD_BYTES,
  MediaParams,
  UploadPackResponse,
  type HttpErrorCode,
} from '../../shared/protocol/index.ts';
import { SiqImportError } from '../../shared/siq/index.ts';
import type { PackService } from '../services/PackService.ts';
import type { HostPackUpload } from '../services/ports.ts';
import { isLocalMachine } from './loopback.ts';

export interface HttpDeps {
  packs: PackService;
  hostPacks: HostPackUpload;
  clientDir: string;
}

export interface HttpOptions {
  /** Лимит размера загружаемого файла; по умолчанию `MAX_UPLOAD_BYTES`. */
  maxUploadBytes?: number;
  /** Разрешить загрузку пакетов не с loopback (по умолчанию только с ноутбука ведущего). */
  allowRemoteHost?: boolean;
}

const NON_SPA_PREFIXES = ['/api', '/media', '/socket.io'];
const MEDIA_CACHE = { maxAge: '365d', immutable: true } as const;

function fail(reply: FastifyReply, status: number, code: HttpErrorCode, message: string): FastifyReply {
  const body: HttpErrorBody = { error: { code, message } };
  return reply.code(status).send(body);
}

function isSpaPath(url: string): boolean {
  const path = url.split('?')[0] ?? url;
  return !NON_SPA_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function errorCodeOf(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code } = error as { code: unknown };
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

export async function registerHttp(app: FastifyInstance, deps: HttpDeps, options: HttpOptions = {}): Promise<void> {
  const { packs, hostPacks } = deps;
  const clientRoot = resolve(deps.clientDir);
  const hasClient = existsSync(clientRoot);

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Одна регистрация static: даёт reply.sendFile для медиа и (если клиент собран) раздаёт клиент.
  if (hasClient) {
    await app.register(fastifyStatic, { root: clientRoot });
  } else {
    await app.register(fastifyStatic, { serve: false });
  }
  await app.register(fastifyMultipart, {
    limits: { fileSize: options.maxUploadBytes ?? MAX_UPLOAD_BYTES, files: 1, fields: 0 },
  });

  app.setNotFoundHandler((request, reply) => {
    if (hasClient && request.method === 'GET' && isSpaPath(request.url)) {
      return reply.sendFile('index.html');
    }
    return fail(reply, 404, 'not_found', 'Не найдено.');
  });

  app.setErrorHandler((error, request, reply) => {
    const status = (error as { statusCode?: number }).statusCode;
    if (status !== undefined && status >= 400 && status < 500) {
      request.log.warn({ err: error }, 'http client error');
      const isUpload = request.url.split('?')[0] === '/api/packs';
      return isUpload
        ? fail(reply, status, 'invalid_file', 'Не удалось прочитать загруженный файл.')
        : fail(reply, status, 'not_found', 'Не найдено.');
    }
    request.log.error({ err: error }, 'unhandled http error');
    return fail(reply, 500, 'internal', 'Внутренняя ошибка сервера.');
  });

  const route = app.withTypeProvider<ZodTypeProvider>();

  route.post(
    '/api/packs',
    {
      schema: {
        response: {
          200: UploadPackResponse,
          400: HttpErrorBody,
          403: HttpErrorBody,
          409: HttpErrorBody,
          413: HttpErrorBody,
          422: HttpErrorBody,
          500: HttpErrorBody,
        },
      },
    },
    async (request, reply) => {
      const token = request.headers[HOST_TOKEN_HEADER];
      if (!options.allowRemoteHost && !isLocalMachine(request.socket.remoteAddress ?? '')) {
        return fail(reply, 403, 'forbidden', 'Загружать пакеты можно только с компьютера ведущего.');
      }
      if (typeof token !== 'string' || !hostPacks.isHostToken(token)) {
        return fail(reply, 403, 'forbidden', 'Загружать пакеты может только ведущий.');
      }

      let bytes: Uint8Array;
      try {
        const part = await request.file();
        if (!part || part.fieldname !== 'file') {
          return fail(reply, 400, 'invalid_file', 'Выберите файл пакета .siq.');
        }
        bytes = await part.toBuffer();
      } catch (error) {
        const code = errorCodeOf(error);
        if (code === 'FST_REQ_FILE_TOO_LARGE') {
          return fail(reply, 413, 'too_large', 'Файл слишком большой.');
        }
        if (code?.startsWith('FST_')) {
          return fail(reply, 400, 'invalid_file', 'Не удалось прочитать загруженный файл.');
        }
        request.log.error({ err: error }, 'upload read failed');
        return fail(reply, 500, 'internal', 'Внутренняя ошибка сервера.');
      }

      try {
        return await hostPacks.replacePack(token, bytes);
      } catch (error) {
        if (error instanceof SiqImportError) return fail(reply, 422, error.code, error.message);
        if (error instanceof AppError) {
          if (error.code === 'forbidden') return fail(reply, 403, 'forbidden', error.message);
          if (error.code === 'not_in_lobby' || error.code === 'wrong_phase') {
            return fail(reply, 409, 'pack_conflict', error.message);
          }
        }
        request.log.error({ err: error }, 'pack import failed');
        return fail(reply, 500, 'internal', 'Внутренняя ошибка сервера.');
      }
    },
  );

  route.get('/media/:packId/*', async (request, reply) => {
    const params = MediaParams.safeParse(request.params);
    if (!params.success) return fail(reply, 404, 'not_found', 'Не найдено.');
    const src = params.data['*'];
    if (!MediaPath.safeParse(src).success) return fail(reply, 404, 'not_found', 'Не найдено.');

    const file = await packs.resolveMedia(params.data.packId, src);
    if (!file) return fail(reply, 404, 'not_found', 'Не найдено.');
    return reply.sendFile(file.filePath, file.root, MEDIA_CACHE);
  });
}
