import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppError, HOST_TOKEN_HEADER, UploadPackResponse } from '../../shared/protocol/index.ts';
import { buildSiq } from '../../shared/siq/testing/buildSiq.ts';
import { createPackService } from '../services/PackService.ts';
import { registerHttp } from './http.ts';

const NS = 'https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd';
const IMAGE = new Uint8Array(Array.from({ length: 100 }, (_, i) => i));
const CONTENT_XML = `<?xml version="1.0" encoding="utf-8"?>
<package name="Тест" version="5" xmlns="${NS}"><rounds><round name="Р"><themes><theme name="Т"><questions>
<question price="100"><params><param name="question" type="content"><item>Что?</item><item type="image" isRef="True">pic.png</item></param></params><right><answer>О</answer></right></question>
</questions></theme></themes></round></rounds></package>`;
const siq = () => buildSiq({ contentXml: CONTENT_XML, files: { 'Images/pic.png': IMAGE } });

const BOUNDARY = 'testboundary';
function multipart(content: Uint8Array, fieldname = 'file'): { payload: Buffer; headers: Record<string, string> } {
  const head = `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${fieldname}"; filename="p.siq"\r\nContent-Type: application/octet-stream\r\n\r\n`;
  const tail = `\r\n--${BOUNDARY}--\r\n`;
  return {
    payload: Buffer.concat([Buffer.from(head), Buffer.from(content), Buffer.from(tail)]),
    headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` },
  };
}

const TOKEN = 'host-token';
let dir: string;
let app: FastifyInstance;

async function setup(opts: { maxUploadBytes?: number; withClient?: boolean; allowRemoteHost?: boolean; busy?: boolean } = {}): Promise<void> {
  const clientDir = join(dir, 'client');
  if (opts.withClient) {
    await mkdir(clientDir);
    await writeFile(join(clientDir, 'index.html'), '<html>spa</html>');
  }
  const packs = createPackService(join(dir, 'packs'));
  app = Fastify();
  await registerHttp(
    app,
    {
      packs,
      hostPacks: {
        isHostToken: (t) => t === TOKEN,
        replacePack: async (_token, bytes) => {
          if (opts.busy) throw new AppError('not_in_lobby');
          const { summary, report } = await packs.importSiq(bytes);
          return { pack: summary, report };
        },
      },
      clientDir,
    },
    { maxUploadBytes: opts.maxUploadBytes, allowRemoteHost: opts.allowRemoteHost },
  );
  await app.ready();
}

async function upload(content: Uint8Array, token: string | null = TOKEN, fieldname = 'file', remoteAddress?: string) {
  const { payload, headers } = multipart(content, fieldname);
  return app.inject({
    method: 'POST',
    url: '/api/packs',
    payload,
    remoteAddress,
    headers: token === null ? headers : { ...headers, [HOST_TOKEN_HEADER]: token },
  });
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'buzzr-http-'));
});

afterEach(async () => {
  await app.close();
  await rm(dir, { recursive: true, force: true });
});

describe('POST /api/packs', () => {
  it('с токеном загружает пакет и отвечает UploadPackResponse', async () => {
    await setup();
    const res = await upload(siq());
    expect(res.statusCode).toBe(200);
    const body = UploadPackResponse.parse(res.json());
    expect(body.pack.name).toBe('Тест');
    expect(body.pack.mediaCount).toBe(1);
  });

  it('пакет нельзя заменить вне лобби', async () => {
    await setup({ busy: true });
    const res = await upload(siq());
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('pack_conflict');
  });

  it('без токена и с неверным токеном — 403 forbidden', async () => {
    await setup();
    for (const token of [null, 'wrong']) {
      const res = await upload(siq(), token);
      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual({ error: { code: 'forbidden' } });
    }
  });

  it('с не-loopback адреса — 403, если не разрешён allowRemoteHost', async () => {
    await setup();
    const res = await upload(siq(), TOKEN, 'file', '192.168.1.10');
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('forbidden');
  });

  it('allowRemoteHost разрешает загрузку с чужого адреса', async () => {
    await setup({ allowRemoteHost: true });
    expect((await upload(siq(), TOKEN, 'file', '192.168.1.10')).statusCode).toBe(200);
  });

  it('octet-stream — 4xx invalid_file, не 500', async () => {
    await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/api/packs',
      payload: Buffer.from([1, 2, 3]),
      headers: { 'content-type': 'application/octet-stream', [HOST_TOKEN_HEADER]: TOKEN },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
    expect(res.json().error.code).toBe('invalid_file');
  });

  it('слишком большой файл — 413 too_large', async () => {
    await setup({ maxUploadBytes: 100 });
    const res = await upload(siq());
    expect(res.statusCode).toBe(413);
    expect(res.json().error.code).toBe('too_large');
  });

  it('битый файл — 422 с кодом импорта', async () => {
    await setup();
    const res = await upload(new Uint8Array([1, 2, 3, 4]));
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('not_zip');
  });

  it('нет поля file — 400 invalid_file', async () => {
    await setup();
    const res = await upload(siq(), TOKEN, 'other');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid_file');
  });

  it('не multipart — 400 invalid_file', async () => {
    await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/api/packs',
      payload: { a: 1 },
      headers: { [HOST_TOKEN_HEADER]: TOKEN },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid_file');
  });
});

/** Адрес картинки пакета: случайное имя из `media.json`. */
async function picUrl(id: string): Promise<string> {
  const names = JSON.parse(await readFile(join(dir, 'packs', id, 'media.json'), 'utf8')) as Record<string, string>;
  return `/media/${id}/${names['Images/pic.png']}`;
}

describe('GET /media/:packId/*', () => {
  async function uploaded(): Promise<string> {
    const res = await upload(siq());
    return UploadPackResponse.parse(res.json()).pack.id;
  }

  it('отдаёт файл с Content-Type и immutable-кэшем', async () => {
    await setup();
    const id = await uploaded();
    const res = await app.inject({ method: 'GET', url: await picUrl(id) });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('image/png');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.headers['content-security-policy']).toBe('sandbox');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.rawPayload.equals(Buffer.from(IMAGE))).toBe(true);
  });

  it('Range → 206 Partial Content', async () => {
    await setup();
    const id = await uploaded();
    const res = await app.inject({
      method: 'GET',
      url: await picUrl(id),
      headers: { range: 'bytes=10-19' },
    });
    expect(res.statusCode).toBe(206);
    expect(res.headers['content-range']).toBe('bytes 10-19/100');
    expect(res.rawPayload.equals(Buffer.from(IMAGE.slice(10, 20)))).toBe(true);
  });

  it('404 на ../, чужой пакет, исходный путь из пакета и неизвестное имя', async () => {
    await setup();
    const id = await uploaded();
    const urls = [
      `/media/${id}/%2E%2E%2Fpack.json`,
      `/media/${id}/Images/%2E%2E%2F%2E%2E%2Fpack.json`,
      `/media/${id}/Images/missing.png`,
      `/media/${id}/Images/pic.png`,
      `/media/${id}/pack.json`,
      `/media/${'0'.repeat(32)}/Images/pic.png`,
      `/media/..%2F${id}/Images/pic.png`,
    ];
    for (const url of urls) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(404);
      expect(res.json().error.code).toBe('not_found');
    }
  });
});

describe('раздача клиента', () => {
  it('SPA-фолбэк на index.html для GET, кроме /api, /media, /socket.io', async () => {
    await setup({ withClient: true });
    const spa = await app.inject({ method: 'GET', url: '/play/ABCD' });
    expect(spa.statusCode).toBe(200);
    expect(spa.body).toContain('spa');
    for (const url of ['/api/unknown', '/media', '/socket.io/x']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(404);
      expect(res.json().error.code).toBe('not_found');
    }
  });

  it('без папки клиента — 404 JSON, медиа всё равно работает', async () => {
    await setup();
    const res = await app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    const up = await upload(siq());
    const id = UploadPackResponse.parse(up.json()).pack.id;
    expect((await app.inject({ method: 'GET', url: await picUrl(id) })).statusCode).toBe(200);
  });
});
