import { m } from '../i18n/index.ts';
import {
  HOST_TOKEN_HEADER,
  HttpErrorBody,
  MAX_UPLOAD_BYTES,
  UploadPackResponse,
  type HttpErrorCode,
} from '../../shared/protocol/index.ts';

export type UploadErrorCode = HttpErrorCode | 'network' | 'bad_response';

export class UploadError extends Error {
  readonly code: UploadErrorCode;

  constructor(code: UploadErrorCode) {
    super(UPLOAD_MESSAGES[code]());
    this.name = 'UploadError';
    this.code = code;
  }
}

const UPLOAD_MESSAGES: Record<UploadErrorCode, () => string> = {
  too_large: m.upload_too_large,
  invalid_file: m.upload_invalid_file,
  not_zip: m.upload_not_zip,
  no_content_xml: m.upload_no_content_xml,
  invalid_xml: m.upload_invalid_xml,
  no_package_root: m.upload_no_package_root,
  unsupported_version: m.upload_unsupported_version,
  invalid_package: m.upload_invalid_package,
  empty_package: m.upload_empty_package,
  forbidden: m.upload_forbidden,
  pack_conflict: m.upload_pack_conflict,
  not_found: m.upload_not_found,
  internal: m.upload_internal,
  network: m.upload_network,
  bad_response: m.upload_bad_response,
};

export function uploadErrorMessage(code: UploadErrorCode): string {
  return UPLOAD_MESSAGES[code]();
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** Размер проверяется до отправки: большой файл не уходит по сети зря. */
export function checkUploadSize(sizeBytes: number): UploadErrorCode | null {
  return sizeBytes > MAX_UPLOAD_BYTES ? 'too_large' : null;
}

/** `POST /api/packs`. Ответ разбирается схемами из протокола, ошибка — по коду. */
export async function uploadPack(
  file: File,
  hostToken: string,
  fetchFn: FetchLike = (input, init) => fetch(input, init),
): Promise<UploadPackResponse> {
  const sizeError = checkUploadSize(file.size);
  if (sizeError) throw new UploadError(sizeError);

  const body = new FormData();
  body.append('file', file);

  let response: Response;
  try {
    response = await fetchFn('/api/packs', { method: 'POST', body, headers: { [HOST_TOKEN_HEADER]: hostToken } });
  } catch {
    throw new UploadError('network');
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new UploadError(response.status === 413 ? 'too_large' : 'bad_response');
  }

  if (response.ok) {
    const parsed = UploadPackResponse.safeParse(json);
    if (!parsed.success) throw new UploadError('bad_response');
    return parsed.data;
  }
  const failure = HttpErrorBody.safeParse(json);
  throw new UploadError(failure.success ? failure.data.error.code : 'bad_response');
}
