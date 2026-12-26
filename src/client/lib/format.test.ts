import { describe, expect, it } from 'vitest';
import { m } from '../i18n/index.ts';
import {
  buildJoinUrl,
  formatBytes,
  formatDate,
  formatDelta,
  formatLag,
  formatRelative,
  formatRating,
  formatScore,
  groupByDay,
  sizeByLength,
  normalizeCode,
  packStatsLine,
  packStatsParts,
  parseScoreInput,
  questionTypeLabel,
  resolveJoinUrl,
  roundOverline,
  roundTitle,
} from './format.ts';

describe('format', () => {
  it('formatBytes', () => {
    expect(formatBytes(512)).toBe('512 Б');
    expect(formatBytes(1536)).toBe('1,5 КБ');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5,0 МБ');
  });

  it('плюрализация через сообщения: 0/1/2/5/11/21/22/111', () => {
    const ns = [0, 1, 2, 5, 11, 21, 22, 111];
    expect(ns.map((count) => m.packs_stat_questions({ count }))).toEqual([
      '0 вопросов',
      '1 вопрос',
      '2 вопроса',
      '5 вопросов',
      '11 вопросов',
      '21 вопрос',
      '22 вопроса',
      '111 вопросов',
    ]);
  });

  it('packStatsLine пропускает незаданные поля', () => {
    expect(packStatsLine({ rounds: 2, themes: 12, questions: 61 })).toBe('2 раунда · 12 тем · 61 вопрос');
    expect(packStatsLine({ questions: 5 })).toBe('5 вопросов');
    expect(packStatsLine({})).toBe('');
    expect(packStatsParts({ rounds: 3, questions: 75 })).toEqual(['3 раунда', '75 вопросов']);
  });

  it('тип вопроса: известный по-русски, неизвестный как есть', () => {
    expect(questionTypeLabel('stake')).toBe('Аукцион');
    expect(questionTypeLabel('weird')).toBe('weird');
  });

  it('код комнаты и ссылка входа', () => {
    expect(normalizeCode('  abcd ')).toBe('ABCD');
    expect(buildJoinUrl('http://192.168.1.5:5173', 'ABCD')).toBe('http://192.168.1.5:5173/join/ABCD');
  });
});

describe('resolveJoinUrl', () => {
  const lan = { origin: 'http://192.168.1.5:5173', hostname: '192.168.1.5' };
  const local = { origin: 'http://localhost:5173', hostname: 'localhost' };

  it('ссылка сервера в приоритете', () => {
    expect(resolveJoinUrl('http://10.0.0.2:5173/join/ABCD', local, 'ABCD')).toBe('http://10.0.0.2:5173/join/ABCD');
  });

  it('фолбэк от адреса страницы', () => {
    expect(resolveJoinUrl(null, lan, 'ABCD')).toBe('http://192.168.1.5:5173/join/ABCD');
  });

  it('для localhost фолбэка нет', () => {
    expect(resolveJoinUrl(null, local, 'ABCD')).toBeNull();
    expect(resolveJoinUrl(null, { origin: 'http://127.0.0.1:3000', hostname: '127.0.0.1' }, 'ABCD')).toBeNull();
  });
});

describe('roundOverline / roundTitle', () => {
  it('не дублирует номер, если он уже в названии', () => {
    expect(roundOverline('1-й раунд', 0)).toBeNull();
    expect(roundOverline('Раунд 2', 1)).toBeNull();
    expect(roundOverline('Разминка', 0)).toBe('Раунд 1');
    expect(roundOverline('  ', 2)).toBeNull();
    expect(roundTitle('', 2)).toBe('Раунд 3');
    expect(roundTitle('Разминка', 0)).toBe('Разминка');
  });
});

const NBSP = String.fromCodePoint(0xa0);
const MINUS = String.fromCodePoint(0x2212);

describe('formatScore / formatDelta', () => {
  it('разряды через неразрывный пробел, четырёхзначные тоже', () => {
    expect(formatScore(0)).toBe('0');
    expect(formatScore(999)).toBe('999');
    expect(formatScore(1500)).toBe(`1${NBSP}500`);
    expect(formatScore(1_234_567)).toBe(`1${NBSP}234${NBSP}567`);
  });

  it('минус U+2212, не дефис', () => {
    expect(formatScore(-200)).toBe(`${MINUS}200`);
    expect(formatScore(-1500)).toBe(`${MINUS}1${NBSP}500`);
  });

  it('дельта со знаком', () => {
    expect(formatDelta(300)).toBe('+300');
    expect(formatDelta(-300)).toBe(`${MINUS}300`);
    expect(formatDelta(1000)).toBe(`+1${NBSP}000`);
    expect(formatDelta(0)).toBe('+0');
  });
});

describe('parseScoreInput', () => {
  it('целое со знаком, иначе null', () => {
    expect(parseScoreInput('300')).toBe(300);
    expect(parseScoreInput(' -50 ')).toBe(-50);
    expect(parseScoreInput(`${MINUS}50`)).toBe(-50);
    expect(parseScoreInput('')).toBeNull();
    expect(parseScoreInput('1,5')).toBeNull();
    expect(parseScoreInput('abc')).toBeNull();
    expect(parseScoreInput('123456789')).toBeNull();
  });
});

describe('formatLag', () => {
  it('запятая, плюс и не меньше нуля', () => {
    expect(formatLag(120)).toBe('+0,12 с');
    expect(formatLag(0)).toBe('+0,00 с');
    expect(formatLag(1500)).toBe('+1,50 с');
    expect(formatLag(-40)).toBe('+0,00 с');
  });
});

describe('packStatsLine', () => {
  it('склоняет и пропускает незаданные поля', () => {
    expect(packStatsLine({ rounds: 2, themes: 12, questions: 61 })).toBe('2 раунда · 12 тем · 61 вопрос');
    expect(packStatsLine({ rounds: 1, questions: 5 })).toBe('1 раунд · 5 вопросов');
    expect(packStatsLine({})).toBe('');
  });
});

describe('formatDate', () => {
  it('параметры форматирования и невалидная дата', () => {
    const iso = '2026-01-05T09:07:00';
    expect(formatDate(iso)).toMatch(/5 янв\.?,? 09:07/);
    expect(formatDate(iso, { dateStyle: 'medium', timeStyle: 'short' })).toMatch(/2026/);
    expect(formatDate('не дата')).toBe('');
  });
});

describe('normalizeCode', () => {
  it('регистр и пробелы; неподходящий ввод не бросает', () => {
    expect(normalizeCode(' abcd ')).toBe('ABCD');
    expect(normalizeCode(' ab ')).toBe('AB');
  });
});

describe('formatRelative', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();

  it('берёт крупнейшую подходящую единицу', () => {
    expect(formatRelative(ago(0), now)).toBe('сейчас');
    expect(formatRelative(ago(5 * 60), now)).toBe('5 мин. назад');
    expect(formatRelative(ago(3 * 3600), now)).toBe('3 ч назад');
    expect(formatRelative(ago(26 * 3600), now)).toBe('вчера');
    expect(formatRelative(ago(14 * 86400), now)).toBe('2 нед. назад');
    expect(formatRelative(ago(400 * 86400), now)).toBe('в прошлом году');
  });

  it('будущее и мусор', () => {
    expect(formatRelative(ago(-600), now)).toBe('сейчас');
    expect(formatRelative('nope', now)).toBe('');
  });
});

describe('sizeByLength', () => {
  const sizes = ['big', 'mid', 'small'];
  it('picks the step by text length', () => {
    expect(sizeByLength('a'.repeat(10), [10, 50], sizes)).toBe('big');
    expect(sizeByLength('a'.repeat(11), [10, 50], sizes)).toBe('mid');
    expect(sizeByLength('a'.repeat(51), [10, 50], sizes)).toBe('small');
  });
});

describe('groupByDay / formatRating', () => {
  // местное время: граница суток не зависит от часового пояса машины
  const at = (month: number, day: number, hour: number, year = 2026) => ({ startedAt: new Date(year, month, day, hour).toISOString() });
  const now = new Date(2026, 11, 23, 10).getTime();

  it('«Сегодня», «Вчера», дата; год — только если не текущий; новые первыми', () => {
    const groups = groupByDay([at(11, 22, 23), at(11, 23, 0), at(11, 23, 9), at(10, 5, 12), at(11, 31, 12, 2025)], now);
    expect(groups.map((group) => group.label)).toEqual([m.packs_history_today(), m.packs_history_yesterday(), '5 ноября', '31 декабря 2025 г.']);
    expect(groups[0]?.items).toEqual([at(11, 23, 9), at(11, 23, 0)]);
    expect(groups[1]?.items).toEqual([at(11, 22, 23)]);
  });

  it('вчера через границу месяца и года', () => {
    expect(groupByDay([at(11, 31, 20, 2025)], new Date(2026, 0, 1, 8).getTime())[0]?.label).toBe(m.packs_history_yesterday());
  });

  it('средняя оценка: одна цифра после запятой', () => {
    expect(formatRating(4.333)).toBe('4,3');
    expect(formatRating(4)).toBe('4');
  });
});
