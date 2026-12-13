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

function fail(reply: FastifyReply, status: number, code: HttpErrorCode): FastifyReply {
  const body: HttpErrorBody = { error: { code } };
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
    return fail(reply, 404, 'not_found');
  });

  app.setErrorHandler((error, request, reply) => {
    const status = (error as { statusCode?: number }).statusCode;
    if (status !== undefined && status >= 400 && status < 500) {
      request.log.warn({ err: error }, 'http client error');
      const isUpload = request.url.split('?')[0] === '/api/packs';
      return isUpload
        ? fail(reply, status, 'invalid_file')
        : fail(reply, status, 'not_found');
    }
    request.log.error({ err: error }, 'unhandled http error');
    return fail(reply, 500, 'internal');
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
        return fail(reply, 403, 'forbidden');
      }
      if (typeof token !== 'string' || !hostPacks.isHostToken(token)) {
        return fail(reply, 403, 'forbidden');
      }

      let bytes: Uint8Array;
      try {
        const part = await request.file();
        if (!part || part.fieldname !== 'file') {
          return fail(reply, 400, 'invalid_file');
        }
        bytes = await part.toBuffer();
      } catch (error) {
        const code = errorCodeOf(error);
        if (code === 'FST_REQ_FILE_TOO_LARGE') {
          return fail(reply, 413, 'too_large');
        }
        if (code?.startsWith('FST_')) {
          return fail(reply, 400, 'invalid_file');
        }
        request.log.error({ err: error }, 'upload read failed');
        return fail(reply, 500, 'internal');
      }

      try {
        return await hostPacks.replacePack(token, bytes);
      } catch (error) {
        if (error instanceof SiqImportError) return fail(reply, 422, error.code);
        if (error instanceof AppError) {
          if (error.code === 'forbidden') return fail(reply, 403, 'forbidden');
          if (error.code === 'not_in_lobby' || error.code === 'pack_importing') {
            return fail(reply, 409, 'pack_conflict');
          }
        }
        request.log.error({ err: error }, 'pack import failed');
        return fail(reply, 500, 'internal');
      }
    },
  );

  route.get('/media/:packId/*', async (request, reply) => {
    const params = MediaParams.safeParse(request.params);
    if (!params.success) return fail(reply, 404, 'not_found');
    const src = params.data['*'];
    if (!MediaPath.safeParse(src).success) return fail(reply, 404, 'not_found');

    const file = await packs.resolveMedia(params.data.packId, src);
    if (!file) return fail(reply, 404, 'not_found');
    // файлы пакета чужие: открытый напрямую HTML или SVG — в отдельном origin, без скриптов и угадывания типа
    reply.header('Content-Security-Policy', 'sandbox').header('X-Content-Type-Options', 'nosniff');
    return reply.sendFile(file.filePath, file.root, MEDIA_CACHE);
  });
}
