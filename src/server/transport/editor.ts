import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { editor, type EditorFailure } from '../../shared/protocol/editor.ts';
import { AppError, HOST_TOKEN_HEADER } from '../../shared/protocol/index.ts';
import { SiqImportError } from '../../shared/siq/index.ts';
import { EditorError, type EditorService } from '../services/EditorService.ts';
import type { HostPackUpload } from '../services/ports.ts';
import { isLoopback } from './loopback.ts';

async function file(req: FastifyRequest) {
  const part = await req.file();
  if (!part || part.fieldname !== 'file') throw new EditorError('invalid_file');
  return part.toBuffer();
}

function local(req: FastifyRequest) {
  const { host, origin } = req.headers;
  return isLoopback(req.socket.remoteAddress ?? '') && !!host
    && /^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]{1,5})?$/.test(host)
    && origin === 'http://' + host && req.headers['x-buzzr-editor'] === '1';
}

/** `rooms` — установка снимка черновика в комнату ведущего (`/api/editor/play`). */
export async function registerEditor(app: FastifyInstance, service: EditorService, rooms: Pick<HostPackUpload, 'replacePackFromDraft'>) {
  const token = randomBytes(32).toString('hex');
  await app.register(async (scope) => {
    const route = scope.withTypeProvider<ZodTypeProvider>();
    scope.addHook('onRequest', async (req, reply) => {
      reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff');
      if (!local(req) || (req.routeOptions.url !== '/api/editor/session' && req.headers['x-editor-token'] !== token)) {
        return reply.code(403).send({ error: { code: 'forbidden' } });
      }
    });
    scope.setErrorHandler((err, req, reply) => {
      const status = (err as { statusCode?: number }).statusCode;
      let error: EditorFailure;
      if (err instanceof EditorError) error = { code: err.code, issues: err.issues };
      else if (err instanceof SiqImportError) error = { code: err.code };
      else if (err instanceof AppError && err.code === 'forbidden') error = { code: 'forbidden' };
      else if (err instanceof AppError && (err.code === 'not_in_lobby' || err.code === 'pack_importing')) error = { code: 'pack_conflict' };
      else if (status === 413) error = { code: 'too_large' };
      else if (status && status >= 400 && status < 500) error = { code: 'invalid_file' };
      else {
        req.log.error({ err }, 'editor request failed');
        error = { code: 'internal' };
      }
      const code = error.code;
      const conflict = code === 'revision_conflict' || code === 'pack_conflict';
      const http = code === 'internal' ? 500 : code === 'forbidden' ? 403 : code === 'not_found' ? 404
        : code === 'too_large' ? 413 : conflict ? 409 : 422;
      reply.code(http).send(editor.failure.parse({ error }));
    });
    route.post('/api/editor/session', async () => ({ token }));
    route.post('/api/editor/list', async () => service.list());
    route.post('/api/editor/create', async () => service.create());
    route.post('/api/editor/get', { schema: { body: editor.params } }, (req) => service.get(req.body.id));
    for (const action of ['save', 'copy']) {
      route.post('/api/editor/' + action, { bodyLimit: 8 * 1024 ** 2, schema: { body: editor.save } },
        (req) => service.save(req.body, req.body.draft, action === 'copy'));
    }
    route.post('/api/editor/remove', { schema: { body: editor.remove } }, async (req) => {
      await service.remove(req.body);
      return {};
    });
    route.post('/api/editor/upload/:id', { schema: { params: editor.params } }, async (req) => {
      return service.upload(req.params.id, await file(req));
    });
    route.post('/api/editor/media', { schema: { body: editor.media } }, async (req, reply) => {
      const { data, mime } = await service.read(req.body.id, req.body.path);
      return reply.type(mime).header('Content-Security-Policy', "default-src 'none'; sandbox").send(data);
    });
    route.post('/api/editor/import', async (req) => service.preview(await file(req)));
    route.post('/api/editor/confirm', { schema: { body: editor.finishImport } }, async (req) =>
      (await service.confirm(req.body.importId, req.body.confirm)) ?? {});
    route.post('/api/editor/play', { schema: { body: editor.play } }, async (req) => {
      const hostToken = req.headers[HOST_TOKEN_HEADER];
      if (typeof hostToken !== 'string') throw new AppError('forbidden');
      return rooms.replacePackFromDraft(hostToken, req.body);
    });
    route.post('/api/editor/export', { schema: { body: editor.export } }, async (req, reply) => {
      const bytes = await service.export(req.body);
      return reply.type('application/octet-stream').send(Buffer.from(bytes));
    });
  });
}
