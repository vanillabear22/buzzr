import { describe, expect, it } from 'vitest';
import type { HostPhaseView, PlayerPublic } from '../../../shared/game/index.ts';
import { questionJournal, type JournalSegment } from './journal.ts';

type QuestionPhase = Extract<HostPhaseView, { kind: 'question' }>;

const players: PlayerPublic[] = [
  { id: 'a', name: 'Аня', color: 0, score: 0, connected: true },
  { id: 'g', name: 'Гоша', color: 1, score: 0, connected: true },
  { id: 'v', name: 'Вика', color: 3, score: 0, connected: true },
];

function phase(extra: Partial<QuestionPhase>): QuestionPhase {
  return {
    kind: 'question', frames: null, round: { index: 0, name: 'Разминка' }, board: { themes: [] }, chooserId: 'a',
    themeIndex: 0, questionIndex: 0, themeName: 'Города', price: 400,
    step: { kind: 'reading', reason: null }, excluded: [], timer: null, buzzes: [], answeringId: null,
    solo: null, results: [], questionType: 'simple', secret: null, auction: null, group: null, answerText: null, waitsForHost: false, entries: [],
    controls: { kind: 'none' }, type: 'simple', content: [], options: [], answers: [], wrongAnswers: [], answerContent: [], sources: [],
    ...extra,
  };
}

const text = (rows: JournalSegment[][]) => rows.map((row) => row.map((seg) => ('text' in seg ? seg.text : `●${seg.dot}`)).join(''));

describe('questionJournal', () => {
  it('чтение: только выбор ячейки', () => {
    expect(text(questionJournal(phase({}), players))).toEqual(['●0 Аня — «Города, 400»']);
  });

  it('ответ: открытие, первое нажатие и опоздавшие с отставанием', () => {
    const rows = questionJournal(phase({
      step: { kind: 'answering', reason: null }, answeringId: 'a',
      buzzes: [{ playerId: 'a', lagMs: 0 }, { playerId: 'g', lagMs: 140 }, { playerId: 'v', lagMs: 310 }],
    }), players);
    expect(text(rows)).toEqual([
      '●0 Аня — «Города, 400»',
      'Можно отвечать',
      '●0 Аня — первое нажатие',
      '●1 Гоша +0,14 с · ●3 Вика +0,31 с',
    ]);
  });

  it('показ: вердикты с дельтой и «ответ показан»', () => {
    const rows = questionJournal(phase({
      step: { kind: 'reveal', reason: null },
      results: [{ playerId: 'g', correct: false, delta: -400 }, { playerId: 'a', correct: true, delta: 400 }],
    }), players);
    expect(text(rows)).toEqual([
      '●0 Аня — «Города, 400»',
      'Можно отвечать',
      '●1 Гоша — неверно, −400',
      '●0 Аня — верно, +400',
      'Ответ показан',
    ]);
  });

  it('никто не нажал; без выбирающего — просто вопрос', () => {
    const rows = questionJournal(phase({ chooserId: null, step: { kind: 'awaitReveal', reason: 'noBuzz' } }), players);
    expect(text(rows)).toEqual(['Вопрос «Города, 400»', 'Можно отвечать', 'Время вышло. Нет ответа']);
  });

  it('вопрос одному игроку: кнопки не открывались, вердикт без нулевой дельты', () => {
    const rows = questionJournal(phase({
      step: { kind: 'awaitReveal', reason: 'wrong' }, solo: { playerId: 'g', win: 400, lose: 0 },
      results: [{ playerId: 'g', correct: false, delta: 0 }],
    }), players);
    expect(text(rows)).toEqual(['●0 Аня — «Города, 400»', '●1 Гоша — неверно']);
  });
});
