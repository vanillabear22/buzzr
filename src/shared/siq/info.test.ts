import { describe, expect, it } from 'vitest';
import { inherit, readAnswers, readInfo, type InfoRefResolver } from './info.ts';
import { child, parseXml, type XmlNode } from './xml.ts';

function question(body: string): XmlNode {
  const pkg = child(parseXml(`<package><question>${body}</question></package>`), 'package');
  const node = pkg && child(pkg, 'question');
  if (!node) throw new Error('bad fixture');
  return node;
}

const GLOBALS: Record<'author' | 'source', Record<string, string>> = {
  author: { a1: 'Иван Петров' },
  source: { s1: 'Энциклопедия' },
};
const globals: InfoRefResolver = (kind, id) => GLOBALS[kind][id];

describe('readInfo', () => {
  it('нет <info> — пустые списки без комментария', () => {
    expect(readInfo(question(''))).toEqual({ authors: [], sources: [] });
  });

  it('читает авторов, источники и комментарий', () => {
    const q = question(
      '<info><authors><author>Аня</author><author>Боря</author></authors>' +
        '<sources><source>Книга</source></sources><comments>Пояснение</comments></info>',
    );
    expect(readInfo(q)).toEqual({ authors: ['Аня', 'Боря'], sources: ['Книга'], comment: 'Пояснение' });
  });

  it('разрешает ссылки @id и примечание после #', () => {
    const q = question(
      '<info><authors><author>@a1</author><author>@missing</author></authors>' +
        '<sources><source>@s1#с.256</source><source>@s1</source></sources></info>',
    );
    expect(readInfo(q, globals)).toEqual({ authors: ['Иван Петров', 'missing'], sources: ['Энциклопедия, с.256', 'Энциклопедия'] });
  });

  it('без resolver ссылки сохраняются текстом без @, пустые значения отбрасываются', () => {
    const q = question('<info><authors><author>@a1</author><author></author><author>Аня</author></authors></info>');
    expect(readInfo(q).authors).toEqual(['a1', 'Аня']);
  });
});

describe('readAnswers', () => {
  it('правильные и неправильные ответы, строки не превращаются в числа', () => {
    const q = question('<right><answer>007</answer><answer>Бонд</answer></right><wrong><answer>Нет</answer></wrong>');
    expect(readAnswers(q)).toEqual({ answers: ['007', 'Бонд'], wrongAnswers: ['Нет'] });
  });

  it('нет правильных ответов — [""]', () => {
    expect(readAnswers(question('<right><answer></answer></right>'))).toEqual({ answers: [''], wrongAnswers: [] });
    expect(readAnswers(question(''))).toEqual({ answers: [''], wrongAnswers: [] });
  });
});

describe('inherit', () => {
  it('своё значение важнее родительского', () => {
    expect(inherit(['А'], ['Б'])).toEqual(['А']);
    expect(inherit([], ['Б'])).toEqual(['Б']);
  });
});
