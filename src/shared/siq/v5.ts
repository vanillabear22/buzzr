import type { ContentItem, Pack, PriceRange, Question, QuestionType, Round, Theme } from '../pack/index.ts';
import { inherit, readAnswers, readInfo, type InfoRefResolver } from './info.ts';
import type { MediaKind, ParseContext, WarningLocation } from './types.ts';
import { attr, child, childText, children, parseBool, parseDuration, parseInteger, text, type XmlNode } from './xml.ts';

/**
 * Парсер формата SIGame v5 (`docs/siq-format.md`, раздел «v5: вопрос»).
 *
 * @param doc Корневой узел `<package>` (элемент, не документ): `attr(doc, 'name')`, `child(doc, 'rounds')`.
 * @param ctx Контекст импорта: `ctx.resolveMedia(...)` для элементов с `isRef=true`, `ctx.warn(...)` для предупреждений.
 * @returns `Pack` без пост-обработки. Пустые темы и раунды парсер оставляет как есть: их удаляет `importSiq`
 *   (`empty_theme_removed`, `empty_round_removed`). Все остальные поля обязательны и должны проходить `Pack.parse`.
 *
 * Что делает парсер сам:
 * - вопросы с `price="-1"` пропускает с `empty_question_removed`; нецелая/невалидная цена → `invalid_price`
 *   (вопрос пропускается);
 * - неизвестный тип вопроса играется как `simple` + `unknown_question_type`; `stakeAll`/`forAll` → `simple`
 *   + `unknown_question_type` (тип пока не поддерживается); неизвестный тип раунда → `standard` + `unknown_round_type`;
 * - допуск числового ответа сохраняет в комментарии ведущему, если автор не указал его в тексте;
 * - неподдерживаемые параметры → `unsupported_param`; неизвестный `item type` → `unknown_content_type`;
 * - медиа-элементы с `isRef=false` (внешние URL) отбрасывает с `ctx.warn('external_media', ...)`;
 * - файлы с `isRef=true` разрешает через `ctx.resolveMedia(kind, имя, location)`; `null` → элемент пропускается;
 * - наследование авторов/источников из `<info>` и `<global>` — в парсере.
 * - вопрос без показываемого содержимого (нет параметра `question`, он пуст или все его элементы отброшены:
 *   внешние ссылки, отсутствующие файлы) пропускается с `empty_question_removed`, кроме `secretNoQuestion`:
 *   у него пустой `content` штатен, вопрос остаётся с `content: []`;
 * - `selectionMode` остаётся неуказанным, если параметра нет: умолчание применяет игровая логика.
 * Бросать исключения на плохих данных не нужно, только предупреждения.
 */
export function parseV5(doc: XmlNode, ctx: ParseContext): Pack {
  const resolveRef = createRefResolver(child(doc, 'global'));
  const info = readInfo(doc, resolveRef);

  const rounds: Round[] = children(child(doc, 'rounds') ?? {}, 'round').map((round) =>
    parseRound(round, info, resolveRef, ctx),
  );

  const tags = children(child(doc, 'tags') ?? {}, 'tag')
    .map(text)
    .filter((tag) => tag.length > 0);

  const pack: Pack = {
    formatVersion: 1,
    name: attr(doc, 'name') ?? '',
    authors: info.authors,
    tags,
    rounds,
  };
  const date = attr(doc, 'date');
  if (date) pack.date = date;
  const difficulty = parseInteger(attr(doc, 'difficulty'));
  if (difficulty !== undefined && difficulty >= 0) pack.difficulty = difficulty;
  const language = attr(doc, 'language');
  if (language) pack.language = language;
  const publisher = attr(doc, 'publisher');
  if (publisher) pack.publisher = publisher;
  const restriction = attr(doc, 'restriction');
  if (restriction) pack.restriction = restriction;
  if (info.comment) pack.comment = info.comment;

  const logo = attr(doc, 'logo')?.trim();
  if (logo) {
    if (logo.startsWith('@')) {
      const src = ctx.resolveMedia('image', logo.slice(1));
      if (src) pack.logo = src;
    } else {
      ctx.warn('external_media', 'Логотип пакета указан внешней ссылкой и пропущен: игра работает без интернета.');
    }
  }
  return pack;
}

interface Inherited {
  authors: string[];
  sources: string[];
}

function field(node: XmlNode, name: string): string {
  return (childText(node, name) ?? attr(node, name) ?? '').trim();
}

/** Ссылки `@id` → записи `<global>`. Структура XSD неточна, поэтому читаем терпимо. */
function createRefResolver(global: XmlNode | undefined): InfoRefResolver {
  const find = (containers: string[], entries: string[], id: string): XmlNode | undefined => {
    if (!global) return undefined;
    for (const containerName of containers) {
      for (const container of children(global, containerName)) {
        for (const entryName of entries) {
          const found = children(container, entryName).find((entry) => attr(entry, 'id') === id);
          if (found) return found;
        }
      }
    }
    return undefined;
  };

  return (kind, id) => {
    if (kind === 'author') {
      const entry = find(['Authors', 'authors'], ['Author', 'author'], id);
      if (!entry) return undefined;
      const name = ['Name', 'SecondName', 'Surname']
        .map((part) => field(entry, part))
        .filter((part) => part.length > 0)
        .join(' ');
      return name || undefined;
    }
    const entry = find(['Sources', 'sources'], ['Source', 'source'], id);
    if (!entry) return undefined;
    const title = field(entry, 'Title');
    if (!title) return undefined;
    const author = field(entry, 'Author');
    return author ? `${title} (${author})` : title;
  };
}

function parseRound(roundNode: XmlNode, parent: Inherited, resolveRef: InfoRefResolver, ctx: ParseContext): Round {
  const name = attr(roundNode, 'name') ?? '';
  const info = readInfo(roundNode, resolveRef);
  const own: Inherited = {
    authors: inherit(info.authors, parent.authors),
    sources: inherit(info.sources, parent.sources),
  };

  const rawKindOriginal = attr(roundNode, 'type')?.trim();
  const rawKind = rawKindOriginal?.toLowerCase();
  let kind: Round['kind'] = 'standard';
  if (rawKind === 'final' || rawKind === 'themelist') {
    kind = 'final';
  } else if (rawKind && rawKind !== 'standart' && rawKind !== 'table') {
    ctx.warn('unknown_round_type', `Неизвестный тип раунда «${rawKindOriginal}», раунд «${name}» играется как обычный.`, {
      round: name,
    });
  }

  const themes = children(child(roundNode, 'themes') ?? {}, 'theme').map((theme) =>
    parseTheme(theme, name, own, resolveRef, ctx),
  );
  const round: Round = { name, kind, themes };
  if (info.comment) round.comment = info.comment;
  return round;
}

function parseTheme(
  themeNode: XmlNode,
  roundName: string,
  parent: Inherited,
  resolveRef: InfoRefResolver,
  ctx: ParseContext,
): Theme {
  const name = attr(themeNode, 'name') ?? '';
  const info = readInfo(themeNode, resolveRef);
  const own: Inherited = {
    authors: inherit(info.authors, parent.authors),
    sources: inherit(info.sources, parent.sources),
  };

  const questions: Question[] = [];
  for (const node of children(child(themeNode, 'questions') ?? {}, 'question')) {
    const question = parseQuestion(node, { round: roundName, theme: name }, own, resolveRef, ctx);
    if (question) questions.push(question);
  }
  const theme: Theme = { name, questions };
  if (info.comment) theme.comment = info.comment;
  return theme;
}

const SIMPLE_TYPES = new Set(['', 'simple', 'withButton']);
const DIRECT_TYPES = new Map<string, QuestionType>([
  ['stake', 'stake'],
  ['noRisk', 'noRisk'],
  ['secret', 'secret'],
  ['secretPublicPrice', 'secretPublicPrice'],
  ['secretNoQuestion', 'secretNoQuestion'],
  ['forYourself', 'noRisk'],
  // устаревшие имена v4
  ['auction', 'stake'],
  ['sponsored', 'noRisk'],
  ['cat', 'secret'],
  ['bagcat', 'secret'],
]);
const UNSUPPORTED_QUESTION_TYPES = new Set(['stakeAll', 'forAll']);
const UNSUPPORTED_PARAMS = new Set([
  'answerOptions',
  'answerDuration',
  'completionMode',
]);

function parseQuestion(
  node: XmlNode,
  base: WarningLocation,
  parent: Inherited,
  resolveRef: InfoRefResolver,
  ctx: ParseContext,
): Question | undefined {
  const rawPrice = attr(node, 'price');
  const price = parseInteger(rawPrice);
  if (price === undefined || price < -1) {
    ctx.warn('invalid_price', `Некорректная цена вопроса «${rawPrice ?? ''}», вопрос пропущен.`, base);
    return undefined;
  }
  const location: WarningLocation = { ...base, question: price };
  if (price === -1) {
    ctx.warn('empty_question_removed', 'Пустой вопрос (цена -1) пропущен.', location);
    return undefined;
  }

  const info = readInfo(node, resolveRef);
  const { answers, wrongAnswers } = readAnswers(node);

  let type: QuestionType = 'simple';
  const rawType = attr(node, 'type')?.trim() ?? '';
  const direct = DIRECT_TYPES.get(rawType);
  if (direct) {
    type = direct;
  } else if (UNSUPPORTED_QUESTION_TYPES.has(rawType)) {
    ctx.warn(
      'unknown_question_type',
      `Тип вопроса «${rawType}» пока не поддерживается, вопрос играется как обычный.`,
      location,
    );
  } else if (!SIMPLE_TYPES.has(rawType)) {
    ctx.warn('unknown_question_type', `Неизвестный тип вопроса «${rawType}», вопрос играется как обычный.`, location);
  }

  let content: ContentItem[] | undefined;
  let answerContent: ContentItem[] = [];
  let theme: string | undefined;
  let priceRange: PriceRange | undefined;
  let selectionMode: Question['selectionMode'];
  let answerType: string | undefined;
  let answerDeviation: string | undefined;

  for (const param of children(child(node, 'params') ?? {}, 'param')) {
    const paramName = attr(param, 'name') ?? '';
    switch (paramName) {
      case 'question':
        content = parseItems(param, ctx, location);
        break;
      case 'answer':
        answerContent = parseItems(param, ctx, location);
        break;
      case 'answerType':
        answerType = text(param);
        break;
      case 'answerDeviation':
        answerDeviation = text(param);
        break;
      case 'theme': {
        const value = text(param);
        if (value) theme = value;
        break;
      }
      case 'price': {
        priceRange = parsePriceRange(param);
        if (!priceRange) ctx.warn('unsupported_param', 'Параметр «price» имеет неверный формат и пропущен.', location);
        break;
      }
      case 'selectionMode': {
        const value = text(param);
        if (value === 'any' || value === 'exceptCurrent') {
          selectionMode = value;
        } else {
          ctx.warn('unsupported_param', `Значение «${value}» параметра «selectionMode» не поддерживается.`, location);
        }
        break;
      }
      default:
        ctx.warn(
          'unsupported_param',
          UNSUPPORTED_PARAMS.has(paramName)
            ? `Параметр «${paramName}» пока не поддерживается и пропущен.`
            : `Неизвестный параметр «${paramName}» пропущен.`,
          location,
        );
    }
  }

  if (type !== 'secretNoQuestion' && (!content || content.length === 0)) {
    ctx.warn(
      'empty_question_removed',
      'У вопроса нет показываемого содержимого (параметр «question» отсутствует или пуст), вопрос пропущен.',
      location,
    );
    return undefined;
  }

  const question: Question = {
    price,
    type,
    content: content ?? [],
    answerContent,
    answers,
    wrongAnswers,
    authors: inherit(info.authors, parent.authors),
    sources: inherit(info.sources, parent.sources),
  };
  const numericNote = numericAnswerNote(question, info.comment, answerType, answerDeviation, ctx, location);
  const comment = [info.comment, numericNote].filter(Boolean).join('\n');
  if (comment) question.comment = comment;
  if (theme) question.theme = theme;
  if (priceRange) question.priceRange = priceRange;
  if (selectionMode) question.selectionMode = selectionMode;
  return question;
}

function numericAnswerNote(
  question: Question,
  comment: string | undefined,
  answerType: string | undefined,
  answerDeviation: string | undefined,
  ctx: ParseContext,
  location: WarningLocation,
): string | undefined {
  const isNumeric = answerType === 'number';
  if (answerType !== undefined && answerType !== 'text' && !isNumeric) {
    ctx.warn('unsupported_param', 'Параметр «answerType» пока не поддерживается и пропущен.', location);
  }
  if (answerDeviation === undefined) return undefined;
  const deviation = parseInteger(answerDeviation);
  if (!isNumeric || deviation === undefined || deviation < 0) {
    ctx.warn('unsupported_param', 'Параметр «answerDeviation» пока не поддерживается и пропущен.', location);
    return undefined;
  }
  if (deviation === 0) return undefined;

  const texts = [...question.content, ...question.answerContent].flatMap((item) =>
    item.kind === 'text' ? [item.text] : [],
  );
  const toleranceMarks = /(?:±|\+\s*\/\s*[-−])\s*(\d+)(?!\d|[.,]\d)/g;
  const described = [...texts, ...question.answers, comment ?? ''].some((text) =>
    Array.from(text.matchAll(toleranceMarks)).some((match) => Number(match[1]) === deviation),
  );
  return described ? undefined : `Допуск числового ответа ±${deviation}.`;
}

function parsePriceRange(param: XmlNode): PriceRange | undefined {
  const set = child(param, 'numberSet');
  if (!set) return undefined;
  const min = parseInteger(attr(set, 'minimum'));
  const max = parseInteger(attr(set, 'maximum'));
  const rawStep = attr(set, 'step');
  const step = rawStep === undefined ? 0 : parseInteger(rawStep);
  if (min === undefined || max === undefined || step === undefined) return undefined;
  if (min < 0 || step < 0 || min > max) return undefined;
  return { min, max, step };
}

const MEDIA_KINDS = new Set<string>(['image', 'audio', 'video', 'html']);

function parseItems(param: XmlNode, ctx: ParseContext, location: WarningLocation): ContentItem[] {
  const items: ContentItem[] = [];
  for (const node of children(param, 'item')) {
    const type = attr(node, 'type')?.trim() || 'text';
    const value = text(node);
    const placement = attr(node, 'placement')?.trim() || (type === 'audio' ? 'background' : 'screen');
    const duration = parseDuration(attr(node, 'duration'));
    const playback = {
      ...(duration !== undefined && duration > 0 ? { durationSec: duration } : {}),
      waitForFinish: parseBool(attr(node, 'waitForFinish'), true),
    };

    if (type === 'text') {
      if (value) items.push({ kind: 'text', text: value, placement: placement === 'replic' ? 'replic' : 'screen', ...playback });
      continue;
    }
    if (!MEDIA_KINDS.has(type)) {
      ctx.warn('unknown_content_type', `Неизвестный тип элемента контента «${type}» пропущен.`, location);
      continue;
    }
    if (!value) continue;
    const kind = type as MediaKind;
    if (!parseBool(attr(node, 'isRef'), false)) {
      ctx.warn('external_media', `Внешняя ссылка «${value}» пропущена: игра работает без интернета.`, location);
      continue;
    }
    const src = ctx.resolveMedia(kind, value, location);
    if (!src) continue;
    items.push({
      kind,
      src,
      placement: placement === 'background' ? 'background' : 'screen',
      ...playback,
    });
  }
  return items;
}
