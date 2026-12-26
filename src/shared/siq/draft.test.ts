import { expect, it } from 'vitest';
import { draftFromImport } from './draft.ts';
import { exportSiq } from './export.ts';
import { importSiq } from './import.ts';
import { preparePack } from '../pack/draft.ts';
import { buildSiq } from './testing/buildSiq.ts';

it.each([4, 5])('копирует SIQ v%i вместе с отчётом и вложениями', (version) => {
  const body = version === 4
    ? '<type name="custom"/><scenario><atom type="image">@pic.png</atom></scenario>'
    : '<params><param name="question" type="content"><item type="image" isRef="True">pic.png</item></param></params>';
  const question = `<question price="100" ${version === 5 ? 'type="custom"' : ''}>${body}<right><answer>Да</answer></right></question>`;
  const themes = `<themes><theme name="Т"><questions>${question}</questions></theme></themes>`;
  const source = importSiq(buildSiq({
    contentXml: `<package version="${version}" name="Игра"><rounds>
      <round name="Ф" type="final">${themes}</round><round name="Р">${themes}</round>
    </rounds></package>`,
    files: { 'Images/pic.png': new Uint8Array([5]) },
  }));
  let id = 0;
  const { draft, report, media } = draftFromImport(source, () => String(++id));
  expect(draft.rounds.map((r) => r.kind)).toEqual(['final', 'standard']);
  expect(report.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(['unknown_question_type', 'final_not_last']));
  expect(id).toBe(6);
  const q = draft.rounds[0]!.themes[0]!.questions[0]!;
  expect(q).toMatchObject({ id: '3', type: 'simple', content: [{ src: 'Images/pic.png' }] });
  q.answers[0] = 'Нет';
  media[0]!.data[0] = 9;
  expect(source.pack.rounds[0]?.themes[0]?.questions[0]?.answers).toEqual(['Да']);
  expect(source.media[0]?.data[0]).toBe(5);
});

it('дробная длительность в копии округляется, и копия экспортируется', () => {
  const source = importSiq(buildSiq({
    contentXml: `<package version="5" name="Игра"><rounds><round name="Р"><themes><theme name="Т"><questions><question price="1">
      <params><param name="question" type="content"><item duration="00:00:07.6">Кто?</item></param></params>
      <right><answer>Он</answer></right></question></questions></theme></themes></round></rounds></package>`,
  }));
  let id = 0;
  const { draft } = draftFromImport(source, () => String(++id));
  expect(draft.rounds[0]!.themes[0]!.questions[0]!.content).toMatchObject([{ durationSec: 8 }]);
  const ready = preparePack(draft, new Set());
  expect(ready.ok && exportSiq(ready.pack, []).length).toBeGreaterThan(0);
});
