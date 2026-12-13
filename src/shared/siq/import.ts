import { strFromU8 } from 'fflate';
import { Pack, type Round } from '../pack/index.ts';
import { createParseSession } from './media.ts';
import {
  SiqImportError,
  type ImportWarning,
  type ParseContext,
  type SiqImportResult,
  type MediaFile,
} from './types.ts';
import { parseV4 } from './v4.ts';
import { parseV5 } from './v5.ts';
import { attr, child, hasDescendant, parseXml, type XmlNode } from './xml.ts';
import { openZip, type OpenZipOptions, type ZipIndex } from './zip.ts';

function detectVersion(root: XmlNode): 4 | 5 {
  const raw = attr(root, 'version')?.trim();
  const version = raw ? Number(raw) : Number.NaN;
  if (Number.isFinite(version)) {
    if (version > 5) {
      throw new SiqImportError('unsupported_version');
    }
    return version < 5 ? 4 : 5;
  }
  return hasDescendant(root, 'scenario') ? 4 : 5;
}

/** Удаляет пустые темы и раунды, добавляя предупреждения. Парсеры этого не делают. */
function removeEmpty(rounds: Round[], warnings: ImportWarning[]): Round[] {
  const result: Round[] = [];
  for (const round of rounds) {
    const themes = round.themes.filter((theme) => {
      if (theme.questions.length > 0) return true;
      warnings.push({
        code: 'empty_theme_removed',
        location: { round: round.name, theme: theme.name },
      });
      return false;
    });
    if (themes.length === 0) {
      warnings.push({
        code: 'empty_round_removed',
        location: { round: round.name },
      });
      continue;
    }
    result.push({ ...round, themes });
  }
  return result;
}

function usedPaths(pack: Pack): Set<string> {
  const paths = new Set<string>();
  if (pack.logo) paths.add(pack.logo);
  for (const round of pack.rounds) {
    for (const theme of round.themes) {
      for (const question of theme.questions) {
        for (const item of [...question.content, ...question.answerContent]) {
          if (item.kind !== 'text') paths.add(item.src);
        }
      }
    }
  }
  return paths;
}

/** v4: цели ссылок `@id` — `Texts/authors.xml` (`<Authors>`) и `Texts/sources.xml` (`<Sources>`); битый файл — как нет. */
function readTexts(zip: ZipIndex): XmlNode {
  const read = (file: string): XmlNode => {
    const entry = zip.find('Texts', file);
    if (!entry) return {};
    try {
      return parseXml(strFromU8(entry.data));
    } catch {
      return {};
    }
  };
  return { ...read('authors.xml'), ...read('sources.xml') };
}

function runParser(parse: (doc: XmlNode, ctx: ParseContext) => Pack, root: XmlNode, ctx: ParseContext): Pack {
  try {
    return parse(root, ctx);
  } catch (error) {
    if (error instanceof SiqImportError) throw error;
    throw new SiqImportError('invalid_package');
  }
}

/**
 * Импортирует `.siq` в `Pack`. Единственная ошибка, которую бросает функция, — `SiqImportError`.
 * Возвращает пакет, только реально использованные медиафайлы и отчёт с предупреждениями.
 */
export function importSiq(bytes: Uint8Array, options: OpenZipOptions = {}): SiqImportResult {
  const zip = openZip(bytes, options);

  const contentEntry = zip.findRoot('content.xml');
  if (!contentEntry) {
    throw new SiqImportError('no_content_xml');
  }

  let doc: XmlNode;
  try {
    doc = parseXml(strFromU8(contentEntry.data));
  } catch {
    throw new SiqImportError('invalid_xml');
  }

  const root = child(doc, 'package');
  if (!root) {
    throw new SiqImportError('no_package_root');
  }

  const sourceVersion = detectVersion(root);
  const { ctx, warnings, usedMedia } = createParseSession(zip);
  const parsed = runParser(sourceVersion === 4 ? (doc, c) => parseV4(doc, c, readTexts(zip)) : parseV5, root, ctx);

  const rounds = removeEmpty(parsed.rounds, warnings);
  if (rounds.length === 0) {
    throw new SiqImportError('empty_package');
  }
  const validated = Pack.safeParse({ ...parsed, rounds });
  if (!validated.success) {
    throw new SiqImportError('invalid_package');
  }
  const pack = validated.data;
  // финал не последним: раунды после него не сыграются, а первым — его пропустят
  const finalIndex = pack.rounds.findIndex((round) => round.kind === 'final');
  if (finalIndex !== -1 && finalIndex < pack.rounds.length - 1) {
    warnings.push({ code: 'final_not_last', location: { round: pack.rounds[finalIndex]?.name ?? '' } });
  }

  const media: MediaFile[] = [];
  for (const path of usedPaths(pack)) {
    const file = usedMedia.get(path);
    if (file) media.push(file);
  }

  const themes = pack.rounds.reduce((sum, round) => sum + round.themes.length, 0);
  const questions = pack.rounds.reduce(
    (sum, round) => sum + round.themes.reduce((s, theme) => s + theme.questions.length, 0),
    0,
  );

  return {
    pack,
    media,
    report: {
      sourceVersion,
      stats: { rounds: pack.rounds.length, themes, questions, media: media.length },
      warnings,
    },
  };
}
