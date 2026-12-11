import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Pack } from '../pack/index.ts';
import { importSiq } from './import.ts';
import type { SiqImportResult } from './types.ts';

// Реальные пакеты лежат вне app/ (лицензии авторов): в корневом репо Buzzr/fixtures-private/.
const fixturesDir = fileURLToPath(new URL('../../../../fixtures-private/', import.meta.url));
const files = existsSync(fixturesDir)
  ? readdirSync(fixturesDir).filter((name) => name.toLowerCase().endsWith('.siq'))
  : [];

/** Краткая сводка без текстов вопросов и ответов (лицензии авторов). */
function summarize({ pack, media, report }: SiqImportResult, siqName: string) {
  const warnings: Record<string, number> = {};
  for (const w of report.warnings) warnings[w.code] = (warnings[w.code] ?? 0) + 1;
  const rounds = (pack: Pack) =>
    pack.rounds.map((round) => ({
      name: round.name,
      kind: round.kind,
      themes: round.themes.map((theme) => {
        const types: Record<string, number> = {};
        for (const q of theme.questions) types[q.type] = (types[q.type] ?? 0) + 1;
        return { name: theme.name, questions: theme.questions.length, types };
      }),
    }));
  return {
    file: siqName,
    name: pack.name,
    sourceVersion: report.sourceVersion,
    stats: report.stats,
    media: media.length,
    rounds: rounds(pack),
    warnings,
  };
}

describe('реальные пакеты (fixtures-private/*.siq)', () => {
  if (files.length === 0) {
    it.skip(`нет реальных пакетов: положите *.siq в ${fixturesDir}, чтобы включить снапшот-тесты`, () => {});
    return;
  }
  it.each(files)('%s', async (file) => {
    const result = importSiq(new Uint8Array(readFileSync(fixturesDir + file)));
    const summary = summarize(result, file);
    await expect(JSON.stringify(summary, null, 2)).toMatchFileSnapshot(
      `../../../../fixtures-private/__snapshots__/${file.replace(/\.siq$/i, '')}.json`,
    );
  });
});
