import { expect, it } from 'vitest';
import { editorMessage, EditorFailureError, requestEditor } from './editor.ts';

it('повторяет save после смены сессии, но не повторяет запуск комнаты', async () => {
  const original = globalThis.fetch;
  const seen: string[] = [];
  let sessions = 0;
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith('/session')) {
      sessions++;
      return Response.json({ token: String(sessions).repeat(64) });
    }
    const token = new Headers(init?.headers).get('x-editor-token');
    seen.push(String(input) + ':' + token?.slice(0, 1));
    if (String(input).endsWith('/save') && sessions === 2) return Response.json({});
    return Response.json({ error: { code: 'forbidden' } }, { status: 403 });
  };
  try {
    expect((await requestEditor('save', { revision: 1 })).status).toBe(200);
    await expect(requestEditor('play', {}, 'host')).rejects.toThrow('forbidden');
    expect(seen).toEqual(['/api/editor/save:1', '/api/editor/save:2', '/api/editor/play:2']);
    expect(sessions).toBe(2);
  } finally {
    globalThis.fetch = original;
  }
});

it('различает начавшуюся игру и незавершённую загрузку', () => {
  expect(editorMessage(new EditorFailureError({ code: 'not_in_lobby' }))).toContain('Игра уже началась');
  expect(editorMessage(new EditorFailureError({ code: 'pack_importing' }))).toContain('окончания загрузки');
});
