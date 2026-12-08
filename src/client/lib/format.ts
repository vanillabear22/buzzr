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

/**
 * Надзаголовок раунда «Раунд N» или `null`, если номер уже есть в названии («1-й раунд», «Раунд 2»)
 * или название пустое (тогда номер показывается как само название через `roundTitle`).
 */
export function roundOverline(name: string, index: number): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  if (/раунд/i.test(trimmed) && /\d/.test(trimmed)) return null;
  return `Раунд ${index + 1}`;
}

/** Название раунда для заголовка: пустое заменяется на «Раунд N». */
export function roundTitle(name: string, index: number): string {
  return name.trim() || `Раунд ${index + 1}`;
}
