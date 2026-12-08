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
    super(UPLOAD_MESSAGES[code]);
    this.name = 'UploadError';
    this.code = code;
  }
}

const UPLOAD_MESSAGES: Record<UploadErrorCode, string> = {
  too_large: 'Файл слишком большой. Предел 512 МБ.',
  invalid_file: 'Не удалось прочитать файл. Выберите файл .siq.',
  not_zip: 'Это не пакет SIGame: файл не является архивом .siq.',
  no_content_xml: 'В архиве нет content.xml. Это не пакет SIGame.',
  invalid_xml: 'Не удалось прочитать content.xml. Пакет повреждён.',
  unsupported_version: 'Эта версия формата пакета не поддерживается.',
  invalid_package: 'Структура пакета неверна. Проверьте его в SIGame.',
  forbidden: 'Нет прав на загрузку. Обновите страницу пульта.',
  pack_conflict: 'Пакет можно заменить в лобби после завершения текущей загрузки.',
  not_found: 'Сервер не нашёл адрес загрузки. Обновите страницу.',
  internal: 'Ошибка сервера при загрузке. Попробуйте ещё раз.',
  network: 'Не удалось связаться с сервером. Проверьте соединение.',
  bad_response: 'Сервер прислал непонятный ответ. Обновите страницу.',
};

export function uploadErrorMessage(code: UploadErrorCode): string {
  return UPLOAD_MESSAGES[code];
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
