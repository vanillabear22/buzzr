import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { editor } from '../../shared/protocol/editor.ts';
import { AppError, HOST_TOKEN_HEADER, type UploadPackResponse } from '../../shared/protocol/index.ts';
import { EditorError } from '../services/EditorService.ts';
import { createEditorService } from '../services/EditorService.ts';
import { createPackService } from '../services/PackService.ts';
import { registerHttp } from './http.ts';
import { registerEditor } from './editor.ts';

let app: ReturnType<typeof Fastify>;
const played: UploadPackResponse = {
  pack: { id: 'a'.repeat(64), name: 'П', rounds: 1, questions: 1, mediaCount: 0, sizeBytes: 1, importedAt: new Date(0).toISOString(), sourceVersion: 'draft', warnings: 0 },
  report: { sourceVersion: 'draft', stats: { rounds: 1, themes: 1, questions: 1, media: 0 }, warnings: [] },
};
// ведущий `host`; черновик `b…` с ошибками, `c…` — комната не в лобби
const replacePackFromDraft = vi.fn(async (token: string, v: { id: string }) => {
  if (token !== 'host') throw new AppError('forbidden');
  if (v.id === 'b'.repeat(32)) throw new EditorError('draft_invalid');
  if (v.id === 'c'.repeat(32)) throw new AppError('not_in_lobby');
  return played;
});
let root: string;
const headers = { host: 'localhost:3000', origin: 'http://localhost:3000', 'x-buzzr-editor': '1' };
const base = { method: 'POST' as const, url: '/api/editor/session', headers, remoteAddress: '127.0.0.1' };
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'buzzr-local-'));
  app = Fastify();
  const packs = createPackService(join(root, 'packs'));
  const rooms = { isHostToken: () => false, replacePack: vi.fn(), replacePackFromDraft };
  await registerHttp(app, { clientDir: join(root, 'client'), packs, hostPacks: rooms }, { allowRemoteHost: true });
  await registerEditor(app, await createEditorService(join(root, 'drafts')), rooms);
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
  expect((await request('export', doc)).json()).toMatchObject({ error: { code: 'draft_invalid' } });
  expect((await request('save', doc)).statusCode).toBe(200);
  expect((await request('save', doc)).json()).toEqual({ error: { code: 'revision_conflict' } });
  expect((await request('remove', { ...doc, revision: 2 })).statusCode).toBe(200);
  expect((await request('list')).json()).toEqual([]);
});

it('ставит черновик в комнату только по токену ведущего, ошибки — кодами', async () => {
  const { token } = editor.session.parse((await app.inject(base)).json());
  const play = (id: string, host?: string) => app.inject({
    ...base, url: '/api/editor/play', payload: { id, revision: 1 },
    headers: { ...headers, 'x-editor-token': token, ...(host ? { [HOST_TOKEN_HEADER]: host } : {}) },
  });
  const remote = await app.inject({
    ...base, remoteAddress: '192.168.1.12', url: '/api/editor/play', payload: { id: 'a'.repeat(32), revision: 1 },
    headers: { ...headers, 'x-editor-token': token, [HOST_TOKEN_HEADER]: 'host' },
  });
  expect(remote.statusCode).toBe(403);
  expect((await play('a'.repeat(32))).json()).toEqual({ error: { code: 'forbidden' } });
  expect((await play('a'.repeat(32), 'other')).statusCode).toBe(403);
  const ok = await play('a'.repeat(32), 'host');
  expect(ok.statusCode).toBe(200);
  expect(ok.json()).toEqual(played);
  expect((await play('b'.repeat(32), 'host')).json()).toMatchObject({ error: { code: 'draft_invalid' } });
  const conflict = await play('c'.repeat(32), 'host');
  expect([conflict.statusCode, conflict.json()]).toEqual([409, { error: { code: 'pack_conflict' } }]);
  expect((await play('../', 'host')).statusCode).toBe(422);
  expect(replacePackFromDraft).toHaveBeenCalledTimes(4);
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
