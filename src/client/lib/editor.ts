import { m } from '../i18n/index.ts';
import { editor, type EditorFailure } from '../../shared/protocol/editor.ts';
import { HOST_TOKEN_HEADER } from '../../shared/protocol/index.ts';
import { uploadErrorMessage } from './upload.ts';

export class EditorFailureError extends Error {
  constructor(readonly detail: EditorFailure) {
    super(detail.code);
  }
}

export function editorMessage(err: unknown) {
  if (!(err instanceof EditorFailureError)) return m.upload_network();
  const { code } = err.detail;
  switch (code) {
    case 'revision_conflict': return m.ed_conflict();
    case 'unsupported_media': return m.ed_bad_media();
    case 'draft_invalid': return m.ed_invalid();
    case 'export_failed': return m.ed_bad_export();
    case 'forbidden': return m.ed_local();
    case 'not_in_lobby': return m.error_not_in_lobby();
    case 'pack_importing': return m.error_pack_importing();
    case 'pack_conflict': return m.ed_busy();
    default: return uploadErrorMessage(code);
  }
}

const url = '/api/editor/';
let token = '';

async function sessionToken() {
  const session = await fetch(url + 'session', { method: 'POST', headers: { 'x-buzzr-editor': '1' } });
  if (!session.ok) throw new EditorFailureError({ code: 'forbidden' });
  return editor.session.parse(await session.json()).token;
}

export async function requestEditor(action: string, data: unknown = {}, host?: string): Promise<Response> {
  token ||= await sessionToken();
  const headers: Record<string, string> = { 'x-buzzr-editor': '1', 'x-editor-token': token };
  if (host) headers[HOST_TOKEN_HEADER] = host;
  let body: FormData | string;
  if (data instanceof File) {
    body = new FormData();
    body.append('file', data);
  } else {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(data);
  }
  let res = await fetch(url + action, { method: 'POST', headers, body });
  // После перезапуска прежний токен отклоняется до вызова обработчика.
  // Повторяем только запись черновика, не действия ведущего.
  if (res.status === 403 && action === 'save') {
    token = await sessionToken();
    res = await fetch(url + action, { method: 'POST', headers: { ...headers, 'x-editor-token': token }, body });
  }
  if (!res.ok) {
    if (res.status === 403) token = '';
    throw new EditorFailureError(editor.failure.parse(await res.json()).error);
  }
  return res;
}

export async function editorJson(action: string, data?: unknown): Promise<unknown> {
  return (await requestEditor(action, data)).json();
}
