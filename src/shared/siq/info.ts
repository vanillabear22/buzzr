import { child, childText, children, text, type XmlNode } from './xml.ts';

/** Разрешает ссылку `@id` на глобальную запись автора или источника. `undefined` — запись не найдена. */
export type InfoRefResolver = (kind: 'author' | 'source', id: string) => string | undefined;

export interface InfoData {
  authors: string[];
  sources: string[];
  comment?: string;
}

/**
 * Читает блок `<info>` элемента (package, round, theme, question).
 * Ссылки `@id` (у источника — `@id#примечание`) разрешаются через `resolveRef`; неразрешённые отбрасываются.
 * Без `resolveRef` ссылки тоже отбрасываются: в v4 их цели лежат в `Texts/*.xml`, которые мы не читаем.
 */
export function readInfo(owner: XmlNode, resolveRef?: InfoRefResolver): InfoData {
  const info = child(owner, 'info');
  if (!info) return { authors: [], sources: [] };
  const comment = childText(info, 'comments');
  return {
    authors: readList(child(info, 'authors'), 'author', 'author', resolveRef),
    sources: readList(child(info, 'sources'), 'source', 'source', resolveRef),
    ...(comment ? { comment } : {}),
  };
}

/** Своё значение, если оно непустое, иначе унаследованное от родителя. */
export function inherit(own: string[], parent: string[]): string[] {
  return own.length > 0 ? own : parent;
}

/**
 * Читает `<right>` и `<wrong>` вопроса. Если правильных ответов нет, возвращает `[""]` (как SIGame).
 */
export function readAnswers(question: XmlNode): { answers: string[]; wrongAnswers: string[] } {
  const answers = readList(child(question, 'right'), 'answer', 'answer');
  const wrongAnswers = readList(child(question, 'wrong'), 'answer', 'answer');
  return { answers: answers.length > 0 ? answers : [''], wrongAnswers };
}

function readList(
  container: XmlNode | undefined,
  tag: string,
  kind: 'author' | 'source' | 'answer',
  resolveRef?: InfoRefResolver,
): string[] {
  if (!container) return [];
  const result: string[] = [];
  for (const node of children(container, tag)) {
    const value = text(node);
    if (kind !== 'answer' && value.startsWith('@')) {
      const resolved = resolveLink(kind, value.slice(1), resolveRef);
      if (resolved) result.push(resolved);
    } else if (value) {
      result.push(value);
    }
  }
  return result;
}

function resolveLink(kind: 'author' | 'source', link: string, resolveRef?: InfoRefResolver): string | undefined {
  if (!resolveRef) return undefined;
  const hashAt = link.indexOf('#');
  const id = hashAt >= 0 ? link.slice(0, hashAt) : link;
  const note = hashAt >= 0 ? link.slice(hashAt + 1).trim() : '';
  const resolved = resolveRef(kind, id);
  if (!resolved) return undefined;
  return note ? `${resolved}, ${note}` : resolved;
}
