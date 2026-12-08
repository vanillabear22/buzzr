import { XMLParser, XMLValidator } from 'fast-xml-parser';

/**
 * Узел разобранного XML. Форма после `parseXml`:
 * - атрибуты — ключи `@_<имя>` со строковыми значениями (читать через `attr`);
 * - текст элемента — ключ `#text`, всегда строка, обрезанная по краям (читать через `text`);
 * - дочерние элементы — ключи по локальному имени тега (читать через `child`/`children`).
 *
 * `<atom type="image">a.jpg</atom>` → `{ '@_type': 'image', '#text': 'a.jpg' }`;
 * `<atom>текст</atom>` → `{ '#text': 'текст' }`; `<marker/>` → `{ '#text': '' }`.
 * Напрямую ключи не читают: только хелперы ниже.
 */
export type XmlNode = { readonly [key: string]: unknown };

const TEXT_KEY = '#text';
const ATTR_PREFIX = '@_';

/** Теги, которые всегда приходят массивами. Хелперы `children`/`child` не зависят от этого. */
const ARRAY_TAGS = new Set(['round', 'theme', 'question', 'atom', 'item', 'param', 'answer', 'tag', 'author', 'source']);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: ATTR_PREFIX,
  textNodeName: TEXT_KEY,
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  alwaysCreateTextNode: true,
  processEntities: true,
  // В v5 htmlEntities включает числовые ссылки (&#171;, &#xA;); без него они остаются буквально.
  htmlEntities: true,
  ignoreDeclaration: true,
  ignorePiTags: true,
  isArray: (tagName) => ARRAY_TAGS.has(tagName),
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNode(value: unknown): XmlNode | undefined {
  if (isRecord(value)) return value;
  if (typeof value === 'string') return { [TEXT_KEY]: value };
  return undefined;
}

/**
 * Разбирает XML в «документный» узел: его единственный ребёнок — корневой элемент
 * (`child(doc, 'package')`). Некорректный XML → `Error`.
 */
export function parseXml(xml: string): XmlNode {
  const source = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;
  const validation = XMLValidator.validate(source);
  if (validation !== true) {
    throw new Error(`Некорректный XML: ${validation.err.msg}`);
  }
  const doc: unknown = parser.parse(source);
  const node = toNode(doc);
  if (!node) throw new Error('Некорректный XML: пустой документ');
  return node;
}

/** Значение атрибута или `undefined`. */
export function attr(node: XmlNode, name: string): string | undefined {
  const value = node[ATTR_PREFIX + name];
  return typeof value === 'string' ? value : undefined;
}

/** Текст элемента (обрезанный, CDATA и сущности раскрыты); `''`, если текста нет. */
export function text(node: XmlNode): string {
  const value = node[TEXT_KEY];
  return typeof value === 'string' ? value : '';
}

/** Все дочерние элементы с данным локальным именем, в порядке документа. */
export function children(node: XmlNode, name: string): XmlNode[] {
  if (name === TEXT_KEY || name.startsWith(ATTR_PREFIX)) return [];
  const value = node[name];
  const list: unknown[] = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return list.flatMap((item) => {
    const child = toNode(item);
    return child ? [child] : [];
  });
}

/** Первый дочерний элемент с данным именем. */
export function child(node: XmlNode, name: string): XmlNode | undefined {
  return children(node, name)[0];
}

/** Текст первого дочернего элемента `name` или `undefined`, если элемента нет. */
export function childText(node: XmlNode, name: string): string | undefined {
  const found = child(node, name);
  return found ? text(found) : undefined;
}

/** Есть ли элемент с таким именем на любой глубине под `node`. */
export function hasDescendant(node: XmlNode, name: string): boolean {
  for (const [key, value] of Object.entries(node)) {
    if (key === TEXT_KEY || key.startsWith(ATTR_PREFIX)) continue;
    if (key === name) return true;
    const list: unknown[] = Array.isArray(value) ? value : [value];
    for (const item of list) {
      if (isRecord(item) && hasDescendant(item, name)) return true;
    }
  }
  return false;
}

/** Булево значение без учёта регистра (`True`/`true`/`False`/`false`); иное или `undefined` → `fallback`. */
export function parseBool(value: string | undefined, fallback: boolean): boolean {
  const v = value?.trim().toLowerCase();
  if (v === 'true') return true;
  if (v === 'false') return false;
  return fallback;
}

/** Целое число (`-1`, `100`); иное или `undefined` → `undefined`. */
export function parseInteger(value: string | undefined): number | undefined {
  if (value === undefined || !/^-?\d+$/.test(value.trim())) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : undefined;
}

/**
 * Длительность в секундах: `hh:mm:ss`, `hh:mm:ss.fff`, `d.hh:mm:ss` (TimeSpan из .NET)
 * или число секунд (`10`, `7.5`). Невалидное или `undefined` → `undefined`.
 */
export function parseDuration(value: string | undefined): number | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v);
  const m = /^(?:(\d+)\.)?(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(v);
  if (!m) return undefined;
  const [, days, hours, minutes, seconds] = m;
  return Number(days ?? 0) * 86400 + Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}
