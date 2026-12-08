import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLAYER_COLOR_NAMES, PLAYER_HEX } from './player-colors';

type Rgb = readonly [number, number, number];

const INK = '#17142a';
const STAGE = '#221e3a';

/** Матрицы Machado, Oliveira, Fernandes (2009), тяжесть 1.0, в линейном sRGB. */
const CVD = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
} as const;

/** Минимальное расстояние в OKLab, умноженное на 100, между любыми двумя цветами игроков. */
const MIN_DISTANCE = 12;
const MIN_TEXT_CONTRAST = 4.5;
const MIN_SURFACE_CONTRAST = 3;

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function parse(hex: string): Rgb {
  const n = (i: number) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255);
  return [n(1), n(3), n(5)];
}

function simulate(rgb: Rgb, matrix: readonly (readonly number[])[]): Rgb {
  const mix = (row: readonly number[]) => Math.min(1, Math.max(0, (row[0] ?? 0) * rgb[0] + (row[1] ?? 0) * rgb[1] + (row[2] ?? 0) * rgb[2]));
  return [mix(matrix[0] ?? []), mix(matrix[1] ?? []), mix(matrix[2] ?? [])];
}

function oklab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function contrast(a: string, b: string): number {
  const x = luminance(parse(a));
  const y = luminance(parse(b));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function minPairDistance(matrix: readonly (readonly number[])[]) {
  const labs = PLAYER_HEX.map((hex) => oklab(simulate(parse(hex), matrix)));
  let min = Infinity;
  for (let i = 0; i < labs.length; i++) {
    for (let j = i + 1; j < labs.length; j++) {
      const a = labs[i] as Rgb;
      const b = labs[j] as Rgb;
      min = Math.min(min, 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    }
  }
  return min;
}

describe('палитра игроков', () => {
  it('восемь цветов с уникальными подписями', () => {
    expect(PLAYER_HEX).toHaveLength(8);
    expect(PLAYER_COLOR_NAMES).toHaveLength(8);
    expect(new Set(PLAYER_COLOR_NAMES).size).toBe(8);
  });

  it('совпадает с токенами player-* в index.css', () => {
    const css = readFileSync(new URL('./../index.css', import.meta.url), 'utf8');
    PLAYER_HEX.forEach((hex, i) => {
      const match = new RegExp(`--color-player-${i + 1}: *(#[0-9a-fA-F]{6})`).exec(css);
      expect(match?.[1]?.toLowerCase(), `--color-player-${i + 1}`).toBe(hex);
    });
  });

  it.each(Object.entries(CVD))('все пары различимы: %s', (_name, matrix) => {
    expect(minPairDistance(matrix)).toBeGreaterThanOrEqual(MIN_DISTANCE);
  });

  it.each(PLAYER_HEX.map((hex, i) => [i + 1, hex] as const))('player-%i: текст ink читается на цвете, цвет виден на фоне', (_i, hex) => {
    expect(contrast(hex, INK)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect(contrast(hex, STAGE)).toBeGreaterThanOrEqual(MIN_SURFACE_CONTRAST);
  });
});
