import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppError } from '../../shared/protocol/index.ts';
import { editor } from '../../shared/protocol/editor.ts';
import { createEditorService } from '../services/EditorService.ts';
import { createPackService } from '../services/PackService.ts';
import { registerHttp } from './http.ts';
import { registerEditor } from './editor.ts';

let app: ReturnType<typeof Fastify>;
let root: string;
const replaceFromEditor = vi.fn();
const headers = { host: 'localhost:3000', origin: 'http://localhost:3000', 'x-buzzr-editor': '1' };
const base = { method: 'POST' as const, url: '/api/editor/session', headers, remoteAddress: '127.0.0.1' };
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'buzzr-local-'));
  app = Fastify();
  const packs = createPackService(join(root, 'packs'));
  const rooms = { isHostToken: () => false, replacePack: vi.fn(), replaceFromEditor };
  await registerHttp(app, { clientDir: join(root, 'client'), packs, hostPacks: rooms }, { allowRemoteHost: true });
  await registerEditor(app, await createEditorService(join(root, 'drafts')), rooms, packs);
});
afterEach(async () => {
  await app.close();
  await rm(root, { recursive: true, force: true });
});

it('защищает сессию и операции даже при разрешённом удалённом пульте', async () => {
  for (const change of [
    { remoteAddress: '192.168.1.12' },
    { headers: { ...headers, host: 'example.org', origin: 'http://example.org' } },
    { headers: { ...headers, origin: 'http://example.org' } },
    { headers: { ...headers, 'x-buzzr-editor': '' } },
  ]) expect((await app.inject({ ...base, ...change })).statusCode).toBe(403);
  for (const op of ['list', 'media', 'create', 'export', 'play']) {
    expect((await app.inject({ ...base, url: '/api/editor/' + op })).statusCode).toBe(403);
  }
});

it('автор создаёт пустой пакет без комнаты, конфликт и ошибки возвращаются кодами', async () => {
  const { token } = editor.session.parse((await app.inject(base)).json());
  const request = (op: string, payload = {}) => app.inject({
    ...base, url: '/api/editor/' + op, payload, headers: { ...headers, 'x-editor-token': token },
  });
  const doc = editor.document.parse((await request('create')).json());
  expect((await request('list')).json()).toHaveLength(1);
  expect((await request('play', doc)).statusCode).toBe(403);
  expect((await request('export', doc)).json()).toMatchObject({ error: { code: 'draft_invalid' } });
  expect((await request('save', doc)).statusCode).toBe(200);
  expect((await request('save', doc)).json()).toEqual({ error: { code: 'revision_conflict' } });
  expect((await request('remove', { ...doc, revision: 2 })).statusCode).toBe(200);
  expect((await request('list')).json()).toEqual([]);
});

it.each(['not_in_lobby', 'pack_importing'] as const)('возвращает причину отказа %s', async (code) => {
  const { token } = editor.session.parse((await app.inject(base)).json());
  replaceFromEditor.mockRejectedValueOnce(new AppError(code));
  const res = await app.inject({
    ...base, url: '/api/editor/play', headers: { ...headers, 'x-editor-token': token, 'x-host-token': 'host' },
    payload: { id: 'a'.repeat(32), revision: 1 },
  });
  expect(res.statusCode).toBe(409);
  expect(res.json()).toEqual({ error: { code } });
});

it.each(['audio/mp3', 'application/octet-stream', 'image/png'])('для файла без расширения с MIME %s использует содержимое', async (mime) => {
  const { token } = editor.session.parse((await app.inject(base)).json());
  const auth = { ...headers, 'x-editor-token': token };
  const doc = editor.document.parse((await app.inject({ ...base, url: '/api/editor/create', headers: auth })).json());
  const bytes = Buffer.concat([Buffer.from('fffb9064', 'hex'), Buffer.alloc(413)]);
  const res = await app.inject({
    ...base, url: '/api/editor/upload/' + doc.id,
    headers: { ...auth, 'content-type': 'multipart/form-data; boundary=part' },
    payload: Buffer.concat([
      Buffer.from(`--part\r\nContent-Disposition: form-data; name="file"; filename="music"\r\nContent-Type: ${mime}\r\n\r\n`),
      bytes, Buffer.from('\r\n--part--\r\n'),
    ]),
  });
  expect(res.statusCode).toBe(200);
  const { path } = editor.upload.parse(res.json());
  expect(path).toMatch(/^Audio\/.+\.mp3$/);
  const response = await app.inject({ ...base, url: '/api/editor/media', headers: auth, payload: { id: doc.id, path } });
  expect(response.headers['content-type']).toBe('audio/mpeg');
  expect(response.rawPayload).toEqual(bytes);
});
