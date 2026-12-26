import { m } from '../i18n/index.ts';
import { RoomCodeInput } from '../../shared/protocol/index.ts';

const KB = 1024;

/** 1536 → «1,5 КБ». */
export function formatBytes(bytes: number): string {
  const units = [m.common_unit_bytes(), m.common_unit_kilobytes(), m.common_unit_megabytes(), m.common_unit_gigabytes()];
  let value = bytes;
  let unit = 0;
  while (value >= KB && unit < units.length - 1) {
    value /= KB;
    unit += 1;
  }
  const text = unit === 0 || value >= 100 ? Math.round(value).toString() : value.toFixed(1).replace('.', ',');
  return `${text} ${units[unit]}`;
}

const DEFAULT_DATE_OPTIONS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };

/** Дата из ISO-строки по-русски; без `options` — «9 дек., 14:05». Невалидная дата → пустая строка. */
export function formatDate(iso: string, options: Intl.DateTimeFormatOptions = DEFAULT_DATE_OPTIONS): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', options).format(date);
}

/**
 * Счёт: 1500 → «1 500» (неразрывный пробел U+00A0), -200 → «−200» (минус U+2212, не дефис).
 * Разряды расставляются вручную: Intl ru-RU не группирует четырёхзначные числа и зависит от ICU сборки.
 */
export function formatScore(score: number): string {
  const digits = Math.abs(Math.trunc(score)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  return score < 0 ? `\u2212${digits}` : digits;
}

/** Изменение счёта со знаком: 300 → «+300», -300 → «−300». */
export function formatDelta(delta: number): string {
  return delta < 0 ? formatScore(delta) : `+${formatScore(delta)}`;
}

/** Ввод счёта: целое со знаком (допускается «−»), иначе `null`. */
export function parseScoreInput(input: string): number | null {
  const text = input.trim().replace('\u2212', '-');
  if (!/^-?\d{1,8}$/.test(text)) return null;
  return Number(text);
}

/** Отставание от первого нажатия: 120 → «+0,12 с»; отрицательное считается нулём. */
export function formatLag(ms: number): string {
  return m.common_lag_seconds({ value: (Math.max(0, ms) / 1000).toFixed(2).replace('.', ',') });
}

export interface PackStats {
  rounds?: number;
  themes?: number;
  questions?: number;
}

/** [«2 раунда», «12 тем», «60 вопросов»]; незаданные поля пропускаются. */
export function packStatsParts({ rounds, themes, questions }: PackStats): string[] {
  const parts: string[] = [];
  if (rounds !== undefined) parts.push(m.packs_stat_rounds({ count: rounds }));
  if (themes !== undefined) parts.push(m.packs_stat_themes({ count: themes }));
  if (questions !== undefined) parts.push(m.packs_stat_questions({ count: questions }));
  return parts;
}

/** Средняя оценка: «4,3», целая — «4». */
export const formatRating = (average: number): string => average.toLocaleString('ru-RU', { maximumFractionDigits: 1 });

/** «2 раунда · 12 тем · 60 вопросов». */
export const packStatsLine = (stats: PackStats): string => packStatsParts(stats).join(' · ');

/** Единица и сколько их в следующей. */
const RELATIVE_UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ['second', 60],
  ['minute', 60],
  ['hour', 24],
  ['day', 7],
  ['week', 30 / 7],
  ['month', 12],
  ['year', Infinity],
];

/** Давность по-русски: «5 мин. назад», «вчера», «2 нед. назад», «в прошлом году». Будущее — «сейчас». Невалидная дата → пустая строка. */
export function formatRelative(iso: string, now: number): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  let value = Math.min(0, (time - now) / 1000);
  for (const [unit, size] of RELATIVE_UNITS) {
    // короткий стиль читается в строке истории, но «в прошлом г.» — нет: месяцы и годы полностью
    const style = unit === 'month' || unit === 'year' ? 'long' : 'short';
    if (Math.abs(value) < size) return new Intl.RelativeTimeFormat('ru-RU', { numeric: 'auto', style }).format(Math.round(value), unit);
    value /= size;
  }
  return '';
}

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/**
 * Партии по дням местного времени, новые первыми: «Сегодня», «Вчера», дальше дата (год — только если не текущий).
 */
export function groupByDay<T extends { startedAt: string }>(items: readonly T[], now: number): { label: string; items: T[] }[] {
  const today = new Date(now);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const groups: { key: string; label: string; items: T[] }[] = [];
  for (const item of [...items].sort((a, b) => b.startedAt.localeCompare(a.startedAt))) {
    const date = new Date(item.startedAt);
    const key = dayKey(date);
    let group = groups.at(-1);
    if (group?.key !== key) {
      const label = key === dayKey(today) ? m.packs_history_today()
        : key === dayKey(yesterday) ? m.packs_history_yesterday()
          : date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) });
      group = { key, label, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups.map(({ label, items }) => ({ label, items }));
}

/**
 * Код комнаты из ввода: по правилам `RoomCodeInput` (регистр, пробелы). Ввод, который не подходит под код,
 * возвращается обрезанным и в верхнем регистре: сервер ответит «комната не найдена», а не сломается клиент.
 */
export function normalizeCode(input: string): string {
  const parsed = RoomCodeInput.safeParse(input);
  return parsed.success ? parsed.data : input.trim().toUpperCase();
}

/** Адрес, по которому телефон страницу не откроет. */
function isLoopbackHost(hostname: string): boolean {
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
  return m.common_round_number({ number: index + 1 });
}

/** Название раунда для заголовка: пустое заменяется на «Раунд N». */
export function roundTitle(name: string, index: number): string {
  return name.trim() || m.common_round_number({ number: index + 1 });
}

/** Ступень размера шрифта по длине текста: `sizes[i]` для длины до `limits[i]`, последний — для длиннее. */
export function sizeByLength(text: string, limits: readonly number[], sizes: readonly string[]): string {
  const step = limits.findIndex((limit) => text.length <= limit);
  return sizes[step === -1 ? limits.length : step] ?? '';
}

const TYPE_LABELS: Record<string, () => string> = {
  simple: () => m.common_type_simple(),
  stake: () => m.common_type_stake(),
  stakeAll: () => m.common_type_stake_all(),
  noRisk: () => m.common_type_no_risk(),
  secret: () => m.common_type_secret(),
  secretPublicPrice: () => m.common_type_secret_public_price(),
  secretNoQuestion: () => m.common_type_secret_no_question(),
  forAll: () => m.common_type_for_all(),
};

/** Название типа вопроса — единственное место на всех экранах. Неизвестный тип показываем как есть. */
export function questionTypeLabel(type: string): string {
  return TYPE_LABELS[type]?.() ?? type;
}
