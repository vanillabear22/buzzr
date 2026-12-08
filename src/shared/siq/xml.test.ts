import { describe, expect, it } from 'vitest';
import {
  attr,
  child,
  childText,
  children,
  hasDescendant,
  parseBool,
  parseDuration,
  parseInteger,
  parseXml,
  text,
} from './xml.ts';

const root = (xml: string) => {
  const found = child(parseXml(xml), 'package');
  if (!found) throw new Error('нет package');
  return found;
};

describe('parseXml', () => {
  it('элемент только с текстом', () => {
    const atom = children(root('<package><atom>текст</atom></package>'), 'atom')[0];
    expect(atom).toEqual({ '#text': 'текст' });
    expect(text(atom!)).toBe('текст');
    expect(attr(atom!, 'type')).toBeUndefined();
  });

  it('элемент с атрибутами и текстом', () => {
    const item = children(root('<package><item type="image" isRef="True">a.jpg</item></package>'), 'item')[0]!;
    expect(item).toEqual({ '@_type': 'image', '@_isRef': 'True', '#text': 'a.jpg' });
    expect(attr(item, 'type')).toBe('image');
    expect(text(item)).toBe('a.jpg');
  });

  it('пустой самозакрывающийся элемент', () => {
    const atom = children(root('<package><atom type="marker" /><atom/></package>'), 'atom');
    expect(atom).toHaveLength(2);
    expect(text(atom[0]!)).toBe('');
    expect(attr(atom[0]!, 'type')).toBe('marker');
    expect(text(atom[1]!)).toBe('');
  });

  it('вложенные param в params', () => {
    const pkg = root(
      '<package><question><params><param name="a">1</param><param name="b" type="group"><param name="c">2</param></param></params></question></package>',
    );
    const params = child(child(children(pkg, 'question')[0]!, 'params')!, 'param');
    expect(params).toBeDefined();
    const all = children(child(children(pkg, 'question')[0]!, 'params')!, 'param');
    expect(all.map((p) => attr(p, 'name'))).toEqual(['a', 'b']);
    expect(children(all[1]!, 'param').map(text)).toEqual(['2']);
  });

  it('CDATA и сущности', () => {
    const pkg = root('<package name="a&amp;b"><atom><![CDATA[<b>x</b> & y]]></atom><atom>1 &lt; 2</atom></package>');
    expect(attr(pkg, 'name')).toBe('a&b');
    expect(children(pkg, 'atom').map(text)).toEqual(['<b>x</b> & y', '1 < 2']);
  });

  it('значения остаются строками, края обрезаются', () => {
    const pkg = root('<package version="5" difficulty="007"><answer> 007 </answer></package>');
    expect(attr(pkg, 'version')).toBe('5');
    expect(attr(pkg, 'difficulty')).toBe('007');
    expect(text(children(pkg, 'answer')[0]!)).toBe('007');
  });

  it('повторяющиеся элементы всегда массивы, одиночные — не теряются', () => {
    const one = root('<package><rounds><round name="1"/></rounds></package>');
    expect(children(child(one, 'rounds')!, 'round')).toHaveLength(1);
    const two = root('<package><rounds><round/><round/></rounds></package>');
    expect(children(child(two, 'rounds')!, 'round')).toHaveLength(2);
    expect(children(two, 'nothing')).toEqual([]);
    expect(child(two, 'nothing')).toBeUndefined();
  });

  it('снимает namespace-префиксы и декларацию, BOM', () => {
    const doc = parseXml('﻿<?xml version="1.0"?><p:package xmlns:p="urn:x" xmlns="urn:y"><p:info/></p:package>');
    const pkg = child(doc, 'package')!;
    expect(child(pkg, 'info')).toBeDefined();
  });

  it('childText и hasDescendant', () => {
    const pkg = root('<package><info><comments>К</comments></info><a><b><scenario/></b></a></package>');
    expect(childText(child(pkg, 'info')!, 'comments')).toBe('К');
    expect(childText(pkg, 'zzz')).toBeUndefined();
    expect(hasDescendant(pkg, 'scenario')).toBe(true);
    expect(hasDescendant(pkg, 'params')).toBe(false);
  });

  it('children не отдаёт служебные ключи', () => {
    const pkg = root('<package a="1">t</package>');
    expect(children(pkg, '#text')).toEqual([]);
    expect(children(pkg, '@_a')).toEqual([]);
  });

  it('некорректный XML → ошибка', () => {
    expect(() => parseXml('<package><round></package>')).toThrow();
    expect(() => parseXml('не xml')).toThrow();
    expect(() => parseXml('')).toThrow();
  });
});

describe('числовые ссылки на символы', () => {
  it('десятичные и hex в тексте и атрибуте', () => {
    const pkg = root(
      '<package name="Пакет &#171;Ё&#187;" note="a&#xA;b"><answer>Терминатор &#8212; T-800 &#x41;</answer></package>',
    );
    expect(attr(pkg, 'name')).toBe('Пакет «Ё»');
    expect(attr(pkg, 'note')).toBe('a\nb');
    expect(text(children(pkg, 'answer')[0]!)).toBe('Терминатор — T-800 A');
  });

  it('&amp;#1040; не декодируется дважды', () => {
    const pkg = root('<package name="&amp;#1040;"><answer>&amp;#1040; &amp;amp;</answer></package>');
    expect(attr(pkg, 'name')).toBe('&#1040;');
    expect(text(children(pkg, 'answer')[0]!)).toBe('&#1040; &amp;');
  });
});

describe('скалярные хелперы', () => {
  it('parseBool', () => {
    expect(parseBool('True', false)).toBe(true);
    expect(parseBool('false', true)).toBe(false);
    expect(parseBool(undefined, true)).toBe(true);
    expect(parseBool('да', false)).toBe(false);
  });

  it('parseInteger', () => {
    expect(parseInteger('-1')).toBe(-1);
    expect(parseInteger(' 100 ')).toBe(100);
    expect(parseInteger('1.5')).toBeUndefined();
    expect(parseInteger('abc')).toBeUndefined();
    expect(parseInteger(undefined)).toBeUndefined();
  });

  it('parseDuration', () => {
    expect(parseDuration('00:00:10')).toBe(10);
    expect(parseDuration('00:01:30.5')).toBe(90.5);
    expect(parseDuration('1.02:00:00')).toBe(86400 + 7200);
    expect(parseDuration('7.5')).toBe(7.5);
    expect(parseDuration('10')).toBe(10);
    expect(parseDuration('мусор')).toBeUndefined();
    expect(parseDuration('')).toBeUndefined();
    expect(parseDuration(undefined)).toBeUndefined();
  });
});
