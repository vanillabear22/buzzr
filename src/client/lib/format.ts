import type { ImportWarningCode } from '../../shared/protocol/index.ts';

const KB = 1024;

/** 1536 → «1,5 КБ». */
export function formatBytes(bytes: number): string {
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  let value = bytes;
  let unit = 0;
  while (value >= KB && unit < units.length - 1) {
    value /= KB;
    unit += 1;
  }
  const text = unit === 0 || value >= 100 ? Math.round(value).toString() : value.toFixed(1).replace('.', ',');
  return `${text} ${units[unit]}`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
}

/** plural(1, ['вопрос','вопроса','вопросов']) → «вопрос». */
export function plural(n: number, forms: readonly [string, string, string]): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return forms[2];
  if (mod10 === 1) return forms[0];
  if (mod10 >= 2 && mod10 <= 4) return forms[1];
  return forms[2];
}

const WARNING_LABELS: Record<ImportWarningCode, string> = {
  unknown_question_type: 'неизвестный тип вопроса',
  unknown_round_type: 'неизвестный тип раунда',
  unsupported_param: 'неподдерживаемый параметр',
  missing_media: 'нет медиафайла',
  external_media: 'внешняя ссылка на медиа',
  unknown_content_type: 'неизвестный тип контента',
  invalid_price: 'некорректная цена',
  empty_question_removed: 'убран пустой вопрос',
  empty_theme_removed: 'убрана пустая тема',
  empty_round_removed: 'убран пустой раунд',
  unsafe_media_path: 'небезопасный путь к медиа',
};

export function warningLabel(code: ImportWarningCode): string {
  return WARNING_LABELS[code];
}

/** Сводка предупреждений по кодам, по убыванию числа. */
export function summarizeWarnings(warnings: readonly { code: ImportWarningCode }[]): { code: ImportWarningCode; count: number }[] {
  const counts = new Map<ImportWarningCode, number>();
  for (const { code } of warnings) counts.set(code, (counts.get(code) ?? 0) + 1);
  return [...counts].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count);
}

/** Код комнаты из ввода: латиница заглавными без пробелов. */
export function normalizeCode(input: string): string {
  return input.trim().toUpperCase();
}

/** Адрес, по которому телефон страницу не откроет. */
export function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

/**
 * Ссылка входа для общего экрана: от сервера, иначе от адреса страницы.
 * Для localhost фолбэка нет (`null`): QR с таким адресом на телефоне не откроется.
 */
export function resolveJoinUrl(serverUrl: string | null, location: { origin: string; hostname: string }, code: string): string | null {
  if (serverUrl) return serverUrl;
  return isLoopbackHost(location.hostname) ? null : buildJoinUrl(location.origin, code);
}

/** Ссылка входа для экрана: сервер не присылает joinUrl в ScreenView, строим от адреса страницы. */
export function buildJoinUrl(origin: string, code: string): string {
  return `${origin}/join/${code}`;
}
