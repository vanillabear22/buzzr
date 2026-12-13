import type { ContentItem, Pack, PriceRange, Question, QuestionType, Round, Theme } from '../pack/index.ts';
import { createRefResolver, inherit, readAnswers, readInfo, type InfoRefResolver } from './info.ts';
import { parseNumberSet } from './numberSet.ts';
import type { MediaKind, ParseContext, WarningLocation } from './types.ts';
import { attr, child, children, parseBool, parseDuration, parseInteger, text, type XmlNode } from './xml.ts';

/**
 * Парсер формата SIGame v4 (`docs/siq-format.md`, разделы «v4: вопрос» и «Сопоставление v4 → v5»).
 *
 * @param doc Корневой узел `<package>` (элемент, не документ): `attr(doc, 'name')`, `child(doc, 'rounds')`.
 * @param ctx Контекст импорта: `ctx.resolveMedia(...)` для ссылок `@файл`, `ctx.warn(...)` для предупреждений.
 * @param texts Цели ссылок `@id` авторов и источников: узел с корнями `Texts/authors.xml` и `Texts/sources.xml`.
 * @returns `Pack` без пост-обработки. Пустые темы и раунды парсер оставляет как есть: их удаляет `importSiq`
 *   (`empty_theme_removed`, `empty_round_removed`). Все остальные поля обязательны и должны проходить `Pack.parse`.
 *
 * Что делает парсер сам:
 * - вопросы с `price="-1"` и вопросы без показываемого содержимого (пустой `content` после разбора: атомов не было
 *   или все отброшены; кроме `secretNoQuestion` (`bagcat` с `knows=never`), где вопроса нет по правилам) пропускает с `empty_question_removed`; нецелая/невалидная цена → `invalid_price`
 *   (вопрос пропускается);
 * - неизвестный тип вопроса играется как `simple` + `unknown_question_type`;
 *   неизвестный тип раунда → `standard` + `unknown_round_type`;
 * - неподдерживаемые параметры → `unsupported_param`; неизвестный тип атома → `unknown_content_type`;
 * - внешние ссылки (атом без `@`) отбрасывает с `ctx.warn('external_media', ...)`;
 * - файлы `@имя` разрешает через `ctx.resolveMedia(kind, имя, location)`; `null` → элемент пропускается;
 * - наследование авторов/источников и маппинг типов v4 → `QuestionType` — в парсере.
 * Бросать исключения на плохих данных не нужно, только предупреждения; фатально лишь отсутствие `rounds`.
 */
/** Контекст разбора v4: ссылки авторов и источников разрешаются по `Texts/*.xml`. */
type V4Context = ParseContext & { resolveRef: InfoRefResolver };

export function parseV4(doc: XmlNode, parseCtx: ParseContext, texts?: XmlNode): Pack {
  const roundsNode = child(doc, 'rounds');
  if (!roundsNode) throw new Error('В пакете нет элемента rounds');

  const ctx: V4Context = {
    resolveMedia: (...args) => parseCtx.resolveMedia(...args),
    warn: (...args) => parseCtx.warn(...args),
    resolveRef: createRefResolver(texts),
  };
  const info = readInfo(doc, ctx.resolveRef);
  const tags = children(child(doc, 'tags') ?? {}, 'tag')
    .map((tag) => text(tag))
    .filter((tag) => tag.length > 0);

  const difficulty = parseInteger(attr(doc, 'difficulty'));
  const logo = readLogo(attr(doc, 'logo'), ctx);
  const optional = {
    date: attr(doc, 'date'),
    language: attr(doc, 'language'),
    publisher: attr(doc, 'publisher'),
    restriction: attr(doc, 'restriction'),
  };

  const rounds = children(roundsNode, 'round').map((round) => parseRound(round, info, ctx));

  return {
    formatVersion: 1,
    name: attr(doc, 'name') ?? '',
    authors: info.authors,
    sources: info.sources,
    ...(optional.date ? { date: optional.date } : {}),
    ...(difficulty !== undefined && difficulty >= 0 ? { difficulty } : {}),
    ...(optional.language ? { language: optional.language } : {}),
    ...(optional.publisher ? { publisher: optional.publisher } : {}),
    ...(optional.restriction ? { restriction: optional.restriction } : {}),
    tags,
    ...(logo ? { logo } : {}),
    ...(info.comment ? { comment: info.comment } : {}),
    rounds,
  };
}

interface Inherited {
  authors: string[];
  sources: string[];
}

function readLogo(value: string | undefined, ctx: V4Context): string | undefined {
  if (!value) return undefined;
  if (value.startsWith('@')) return ctx.resolveMedia('image', value.slice(1)) ?? undefined;
  ctx.warn('external_media', { target: 'logo' });
  return undefined;
}

function parseRound(node: XmlNode, parent: Inherited, ctx: V4Context): Round {
  const name = attr(node, 'name') ?? '';
  const rawType = attr(node, 'type')?.trim();
  const type = rawType?.toLowerCase();
  let kind: Round['kind'] = 'standard';
  if (type === 'final' || type === 'themelist') {
    kind = 'final';
  } else if (type !== undefined && type !== '' && type !== 'standart' && type !== 'table') {
    ctx.warn('unknown_round_type', { type: rawType ?? '', round: name }, {
      round: name,
    });
  }

  const info = readInfo(node, ctx.resolveRef);
  const own: Inherited = {
    authors: inherit(info.authors, parent.authors),
    sources: inherit(info.sources, parent.sources),
  };
  const themes = children(child(node, 'themes') ?? {}, 'theme').map((theme) => parseTheme(theme, name, own, ctx));
  return { name, kind, themes, ...(info.comment ? { comment: info.comment } : {}) };
}

function parseTheme(node: XmlNode, roundName: string, parent: Inherited, ctx: V4Context): Theme {
  const name = attr(node, 'name') ?? '';
  const info = readInfo(node, ctx.resolveRef);
  const own: Inherited = {
    authors: inherit(info.authors, parent.authors),
    sources: inherit(info.sources, parent.sources),
  };
  const questions: Question[] = [];
  for (const q of children(child(node, 'questions') ?? {}, 'question')) {
    const parsed = parseQuestion(q, { round: roundName, theme: name }, own, ctx);
    if (parsed) questions.push(parsed);
  }
  return { name, questions, ...(info.comment ? { comment: info.comment } : {}) };
}

type Knows = 'after' | 'before' | 'never';

const ATOM_MEDIA: Record<string, MediaKind> = {
  image: 'image',
  voice: 'audio',
  audio: 'audio',
  video: 'video',
  html: 'html',
};

function parseQuestion(
  node: XmlNode,
  where: { round: string; theme: string },
  parent: Inherited,
  ctx: V4Context,
): Question | null {
  const rawPrice = attr(node, 'price');
  const price = parseInteger(rawPrice);
  if (price === -1) {
    ctx.warn('empty_question_removed', { reason: 'negative_price' }, where);
    return null;
  }
  if (price === undefined || price < 0) {
    ctx.warn('invalid_price', { price: rawPrice ?? '' }, where);
    return null;
  }
  const location: WarningLocation = { ...where, question: price };

  let type: QuestionType = 'simple';
  let theme: string | undefined;
  let priceRange: PriceRange | undefined;
  let self = false;
  let knows: Knows = 'after';

  const typeNode = child(node, 'type');
  const typeName = typeNode ? attr(typeNode, 'name')?.trim() : undefined;
  if (typeName !== undefined && typeName !== '' && typeName !== 'simple') {
    switch (typeName) {
      case 'auction':
        type = 'stake';
        break;
      case 'sponsored':
        type = 'noRisk';
        break;
      case 'cat':
      case 'bagcat':
        type = 'secret';
        break;
      default:
        ctx.warn('unknown_question_type', { type: typeName }, location);
    }
  }

  for (const param of typeNode ? children(typeNode, 'param') : []) {
    const name = attr(param, 'name');
    const value = text(param);
    switch (name) {
      case 'theme':
        if (value) theme = value;
        break;
      case 'cost': {
        const set = parseNumberSet(value);
        if (set) priceRange = set;
        else ctx.warn('unsupported_param', { name: 'cost', reason: 'invalid_value', value }, location);
        break;
      }
      case 'self':
        self = parseBool(value, false);
        break;
      case 'knows':
        if (value === 'before' || value === 'never' || value === 'after') knows = value;
        break;
      default:
        ctx.warn('unsupported_param', { name: name ?? '', reason: 'unsupported' }, location);
    }
  }

  const isSecret = type === 'secret';
  if (isSecret && typeName === 'bagcat') {
    if (knows === 'before') type = 'secretPublicPrice';
    else if (knows === 'never') type = 'secretNoQuestion';
  }

  const { content, answerContent } = parseScenario(node, location, ctx);
  if (content.length === 0 && type !== 'secretNoQuestion') {
    ctx.warn(
      'empty_question_removed',
      { reason: 'no_content' },
      location,
    );
    return null;
  }
  const info = readInfo(node, ctx.resolveRef);
  const { answers, wrongAnswers } = readAnswers(node);

  return {
    price,
    type,
    content,
    answerContent,
    answers,
    wrongAnswers,
    ...(info.comment ? { comment: info.comment } : {}),
    authors: inherit(info.authors, parent.authors),
    sources: inherit(info.sources, parent.sources),
    ...(theme ? { theme } : {}),
    ...(priceRange ? { priceRange } : {}),
    ...(isSecret ? { selectionMode: self ? ('any' as const) : ('exceptCurrent' as const) } : {}),
  };
}

function parseScenario(
  node: XmlNode,
  location: WarningLocation,
  ctx: V4Context,
): { content: ContentItem[]; answerContent: ContentItem[] } {
  const content: ContentItem[] = [];
  const answerContent: ContentItem[] = [];
  let target = content;
  let markerSeen = false;

  for (const atom of children(child(node, 'scenario') ?? {}, 'atom')) {
    const type = (attr(atom, 'type')?.trim() ?? 'text') || 'text';
    const value = text(atom);

    if (type === 'marker') {
      if (!markerSeen) {
        markerSeen = true;
        target = answerContent;
      }
      continue;
    }

    const rawTime = attr(atom, 'time');
    const duration = parseDuration(rawTime);
    const playback = {
      ...(duration !== undefined && duration > 0 ? { durationSec: duration } : {}),
      waitForFinish: parseInteger(rawTime) !== -1,
    };

    if (type === 'text' || type === 'say' || type === 'oral') {
      if (value) target.push({ kind: 'text', text: value, placement: type === 'text' ? 'screen' : 'replic', ...playback });
      continue;
    }

    const kind = Object.hasOwn(ATOM_MEDIA, type) ? ATOM_MEDIA[type] : undefined;
    if (!kind) {
      ctx.warn('unknown_content_type', { type }, location);
      continue;
    }
    if (!value) continue;
    if (!value.startsWith('@')) {
      ctx.warn('external_media', { value }, location);
      continue;
    }
    const src = ctx.resolveMedia(kind, value.slice(1), location);
    if (src === null) continue;

    target.push({
      kind,
      src,
      placement: kind === 'audio' ? 'background' : 'screen',
      ...playback,
    });
  }

  return { content, answerContent };
}
