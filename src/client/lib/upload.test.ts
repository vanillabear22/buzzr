import { describe, expect, it } from 'vitest';
import { HOST_TOKEN_HEADER, MAX_UPLOAD_BYTES } from '../../shared/protocol/index.ts';
import { checkUploadSize, uploadPack, UploadError, type FetchLike } from './upload.ts';

const okBody = {
  pack: {
    id: 'p1',
    name: 'Пакет',
    rounds: 1,
    questions: 5,
    mediaCount: 0,
    sizeBytes: 10,
    importedAt: '2026-01-01T10:00:00.000Z',
    sourceVersion: 5,
    warnings: 1,
  },
  report: {
    sourceVersion: 5,
    stats: { rounds: 1, themes: 1, questions: 5, media: 0 },
    warnings: [{ code: 'missing_media', params: { file: 'a.png', folder: 'Images' } }],
  },
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const file = () => new File(['zip'], 'pack.siq');

describe('uploadPack', () => {
  it('отправляет файл с заголовком токена и разбирает ответ', async () => {
    let seen: RequestInit | undefined;
    const fetchFn: FetchLike = async (_url, init) => {
      seen = init;
      return json(okBody);
    };
    const result = await uploadPack(file(), 'tok', fetchFn);
    expect(result.pack.id).toBe('p1');
    expect((seen?.headers as Record<string, string>)[HOST_TOKEN_HEADER]).toBe('tok');
    expect((seen?.body as FormData).get('file')).toBeInstanceOf(File);
  });

  it('код ошибки берётся из тела ответа', async () => {
    const fetchFn: FetchLike = async () => json({ error: { code: 'not_zip' } }, 400);
    await expect(uploadPack(file(), 'tok', fetchFn)).rejects.toMatchObject({ code: 'not_zip' });
  });

  it('сетевой сбой — network', async () => {
    const fetchFn: FetchLike = () => Promise.reject(new TypeError('failed'));
    await expect(uploadPack(file(), 'tok', fetchFn)).rejects.toMatchObject({ code: 'network' });
  });

  it('ответ не по схеме — bad_response', async () => {
    const fetchFn: FetchLike = async () => json({ pack: 1 });
    await expect(uploadPack(file(), 'tok', fetchFn)).rejects.toBeInstanceOf(UploadError);
  });

  it('слишком большой файл не отправляется', async () => {
    let called = false;
    const big = { size: MAX_UPLOAD_BYTES + 1 } as File;
    await expect(
      uploadPack(big, 'tok', async () => {
        called = true;
        return json(okBody);
      }),
    ).rejects.toMatchObject({ code: 'too_large' });
    expect(called).toBe(false);
    expect(checkUploadSize(MAX_UPLOAD_BYTES)).toBeNull();
  });
});
