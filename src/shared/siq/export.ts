import { strToU8, zipSync } from 'fflate';
import { Pack, packMediaPaths, questionItems, type ContentItem, type Question } from '../pack/index.ts';
import { importSiq } from './import.ts';
import type { MediaFile } from './types.ts';

const NS = 'https://github.com/VladimirKhil/SI/blob/master/assets/siq_5.xsd';

export class SiqExportError extends Error {
  readonly code: 'export_failed' | 'too_large';
  constructor(code: 'export_failed' | 'too_large' = 'export_failed') {
    super(code);
    this.code = code;
  }
}

function escapeXml(value: string) {
  if (/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(value)) throw new SiqExportError();
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

function attr(key: string, value: string | number | boolean | undefined) {
  return value === undefined ? '' : ` ${key}="${escapeXml(String(value))}"`;
}

function list(group: string, tag: string, values: string[]) {
  return `<${group}>${values.map((v) => `<${tag}>${escapeXml(v)}</${tag}>`).join('')}</${group}>`;
}

function info({ authors, sources, comment }: { authors?: string[]; sources?: string[]; comment?: string }) {
  const body = (authors?.length ? list('authors', 'author', authors) : '')
    + (sources?.length ? list('sources', 'source', sources) : '')
    + (comment ? `<comments>${escapeXml(comment)}</comments>` : '');
  return body ? `<info>${body}</info>` : '';
}

function duration(seconds: number) {
  if (!Number.isInteger(seconds) || seconds >= 360000) throw new SiqExportError();
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0')).join(':');
}

function item(block: ContentItem) {
  if (block.kind === 'html') throw new SiqExportError();
  const body = block.kind === 'text' ? block.text : block.src.slice(block.src.indexOf('/') + 1);
  const props = attr('type', block.kind) + attr('placement', block.placement)
    + attr('waitForFinish', block.waitForFinish) + attr('isRef', block.kind !== 'text')
    + (block.durationSec ? attr('duration', duration(block.durationSec)) : '');
  return `<item${props}>${escapeXml(body)}</item>`;
}

function question(q: Question) {
  if (q.price > 2147483647) throw new SiqExportError();
  const range = q.priceRange;
  const params = [
    q.theme && `<param name="theme">${escapeXml(q.theme)}</param>`,
    range && `<param name="price" type="numberSet"><numberSet minimum="${range.min}" maximum="${range.max}" step="${range.step}"/></param>`,
    q.selectionMode && `<param name="selectionMode">${q.selectionMode}</param>`,
    `<param name="question" type="content">${q.content.map(item).join('')}</param>`,
    q.answerContent.length ? `<param name="answer" type="content">${q.answerContent.map(item).join('')}</param>` : '',
    q.options && '<param name="answerType">select</param><param name="answerOptions" type="group">'
      + q.options.map((o) => `<param${attr('name', o.label)} type="content">${item(o.item)}</param>`).join('') + '</param>',
  ].join('');
  return `<question price="${q.price}" type="${q.type}">${info(q)}<params>${params}</params>`
    + list('right', 'answer', q.answers) + (q.wrongAnswers.length ? list('wrong', 'answer', q.wrongAnswers) : '')
    + '</question>';
}

export function serializeV5(pack: Pack) {
  if ((pack.difficulty ?? 0) > 4294967295) throw new SiqExportError();
  const props = attr('name', pack.name) + attr('restriction', pack.restriction) + attr('date', pack.date)
    + attr('publisher', pack.publisher) + attr('difficulty', pack.difficulty) + attr('language', pack.language)
    + (pack.logo ? attr('logo', '@' + pack.logo.slice('Images/'.length)) : '');
  const rounds = pack.rounds.map((r) => {
    const themes = r.themes.map((t) =>
      `<theme${attr('name', t.name)}>${info(t)}<questions>${t.questions.map(question).join('')}</questions></theme>`,
    ).join('');
    return `<round${attr('name', r.name)}${r.kind === 'final' ? ' type="final"' : ''}>${info(r)}<themes>${themes}</themes></round>`;
  }).join('');
  return `<?xml version="1.0" encoding="utf-8"?><package xmlns="${NS}" version="5"${props}>`
    + (pack.tags.length ? list('tags', 'tag', pack.tags) : '')
    + `${info(pack)}<rounds>${rounds}</rounds></package>`;
}

/** Приводим только значения по умолчанию SIQ и унаследованные сведения. */
function normalized(input: Pack) {
  const pack = Pack.parse(input);
  for (const r of pack.rounds) for (const t of r.themes) for (const q of t.questions) {
    if (!q.authors.length) q.authors = pack.authors;
    if (!q.sources.length) q.sources = pack.sources;
    if (!q.answers.length) q.answers = [''];
    for (const block of questionItems(q)) {
      block.waitForFinish ??= true;
      if (block.durationSec === 0) delete block.durationSec;
    }
  }
  return JSON.stringify(pack);
}

export function exportSiq(input: Pack, media: MediaFile[], maxBytes = 512 * 1024 ** 2, maxExpanded = 1024 ** 3) {
  const pack = Pack.parse(input);
  const files = new Map(media.map((file) => [file.path, file.data]));
  const paths = packMediaPaths(pack);
  const xml = strToU8(serializeV5(pack));
  const entries: Record<string, Uint8Array> = { 'content.xml': xml };
  let size = xml.length;
  for (const path of paths) {
    const bytes = files.get(path);
    if (!bytes || !bytes.length) throw new SiqExportError();
    size += bytes.length;
    entries[path] = bytes;
  }
  if (size > maxExpanded) throw new SiqExportError('too_large');
  const bytes = zipSync(entries);
  if (bytes.length > maxBytes) throw new SiqExportError('too_large');
  const check = importSiq(bytes);
  if (check.report.warnings.length || normalized(check.pack) !== normalized(pack) || check.media.length !== paths.size) {
    throw new SiqExportError();
  }
  for (const { path, data } of check.media) {
    const original = files.get(path);
    if (!original || original.length !== data.length || data.some((byte, i) => original[i] !== byte)) throw new SiqExportError();
  }
  return bytes;
}
