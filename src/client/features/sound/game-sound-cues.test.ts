import { describe, expect, it } from 'vitest';
import { BUZZ_WINDOW_MS, DEFAULT_SETTINGS, toScreenView, type State } from '../../../shared/game/index.ts';
import { introOver, lobbyWith, opened, question, run, samplePack, started } from '../../../shared/game/testing.ts';
import { gameSoundCues } from './game-sound-cues.ts';

const cues = (before: State, after: State) => gameSoundCues(toScreenView(before, 100).phase, toScreenView(after, 200).phase);

function playFirstQuestion(settings = DEFAULT_SETTINGS) {
  const lobby = run(lobbyWith(3), { type: 'updateSettings', at: 0, settings });
  const intro = run(lobby, { type: 'startGame', at: 0, pack: samplePack(), random: 0 });
  const board = run(intro, { type: 'next', at: 1 });
  const title = run(board, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 });
  const reading = run(title, introOver);
  return { lobby, intro, board, title, reading };
}

describe('звуки общего экрана', () => {
  it('различает начало игры и раунда, не повторяет вступление при получении нового view', () => {
    const { lobby, intro, board } = playFirstQuestion();
    expect(gameSoundCues(null, toScreenView(intro, 0).phase)).toEqual([]);
    expect(gameSoundCues(toScreenView(intro, 0).phase, null)).toEqual([]);
    expect(cues(lobby, intro)).toEqual(['game', 'round']);
    expect(cues(intro, board)).toEqual([]);
    expect(cues(intro, run(intro, { type: 'adjustScore', at: 5, playerId: 'p1', score: -10 }))).toEqual([]);
    expect(cues(board, run(board, { type: 'skipRound', at: 6 }))).toEqual(['round']);
  });

  it('групповой вопрос: на раскрытие всех ответов — один сигнал', () => {
    const pack = samplePack();
    pack.rounds[0]!.themes[0]!.questions[0] = question(100, 'Q', { type: 'forAll' });
    const ids = ['p1', 'p2'];
    const judged = run(lobbyWith(2), { type: 'startGame', at: 0, pack, random: 0 }, { type: 'next', at: 1 },
      { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 }, introOver, { type: 'openButtons', at: 2000 },
      ...ids.map((playerId) => ({ type: 'groupAnswer' as const, at: 2100, playerId, text: 'а' })),
      ...ids.map((playerId) => ({ type: 'groupJudge' as const, at: 2200, playerId, correct: true })));
    expect(cues(judged, run(judged, { type: 'next', at: 2300 }))).toEqual(['reveal']);
  });

  it('ставка всех: вопрос звучит после ставок, вердикт — на каждое раскрытие, показ ответа — на последнее', () => {
    const pack = samplePack();
    pack.rounds[0]!.themes[0]!.questions[0] = question(0, 'Q', { type: 'stakeAll' });
    const ids = ['p1', 'p2'];
    const board = run(lobbyWith(2), { type: 'startGame', at: 0, pack, random: 0 }, { type: 'next', at: 1 });
    const staking = run(board, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 });
    const reading = run(staking, ...ids.map((playerId) => ({ type: 'groupStake' as const, at: 3, playerId, amount: 0 })));
    const judged = run(reading, { type: 'openButtons', at: 2000 },
      ...ids.map((playerId) => ({ type: 'groupAnswer' as const, at: 2100, playerId, text: 'а' })),
      ...ids.map((playerId) => ({ type: 'groupJudge' as const, at: 2200, playerId, correct: playerId === 'p1' })));
    const first = run(judged, { type: 'next', at: 2300 });
    expect(cues(board, staking)).toEqual([]);
    expect(cues(staking, reading)).toEqual(['question']);
    expect(cues(judged, first)).toEqual(['correct']);
    expect(cues(first, run(first, { type: 'next', at: 2400 }))).toEqual(['wrong', 'reveal']);
  });

  it('не озвучивает фальстарт; озвучивает открытие кнопок и первое нажатие в каждом окне', () => {
    const { board, title, reading } = playFirstQuestion();
    const falseStart = run(reading, { type: 'buzz', at: 10, playerId: 'p1' });
    const open = run(falseStart, { type: 'openButtons', at: 1000 });
    const first = run(open, { type: 'buzz', at: 1010, playerId: 'p2' });
    const second = run(first, { type: 'buzz', at: 1011, playerId: 'p3' });
    const answering = run(second, { type: 'timeout', at: 1010 + BUZZ_WINDOW_MS, random: 0 });
    const reopened = run(answering, { type: 'judge', at: 1100, correct: false });
    const secondWindow = run(reopened, { type: 'buzz', at: 1110, playerId: 'p3' });
    expect(cues(board, title)).toEqual(['question']);
    expect(cues(title, reading)).toEqual([]);
    expect(cues(reading, falseStart)).toEqual([]);
    expect(cues(falseStart, falseStart)).toEqual([]);
    expect(cues(falseStart, open)).toEqual(['buttons']);
    expect(cues(open, first)).toEqual(['buzz']);
    expect(cues(first, second)).toEqual([]);
    expect(cues(second, answering)).toEqual([]);
    expect(cues(answering, reopened)).toEqual(['wrong', 'buttons']);
    expect(cues(reopened, secondWindow)).toEqual(['buzz']);
  });

  it('сохраняет и вердикт, и показ ответа при автоматическом раскрытии', () => {
    const { reading } = playFirstQuestion({ ...DEFAULT_SETTINGS, revealAfterCorrect: 'auto' });
    const answering = run(reading, { type: 'openButtons', at: 1000 }, { type: 'buzz', at: 1010, playerId: 'p1' },
      { type: 'timeout', at: 1010 + BUZZ_WINDOW_MS, random: 0 });
    const revealed = run(answering, { type: 'judge', at: 1100, correct: true });
    expect(cues(answering, revealed)).toEqual(['correct', 'reveal']);
    expect(cues(revealed, revealed)).toEqual([]);
  });

  it('озвучивает конец отсчёта один раз, позднее нажатие и ручной показ', () => {
    const open = opened();
    const at = 1000 + DEFAULT_SETTINGS.buzzSec * 1000;
    const expired = run(open, { type: 'timeout', at, random: 0 });
    const revealed = run(expired, { type: 'reveal', at: at + 100 });
    expect(cues(open, expired)).toEqual(['buzzTimeout']);
    expect(cues(expired, expired)).toEqual([]);
    expect(cues(expired, run(expired, { type: 'buzz', at: at + 10, playerId: 'p1' }))).toEqual(['buzz']);
    expect(cues(open, run(open, { type: 'buzz', at, playerId: 'p1' }))).toEqual(['buzzTimeout', 'buzz']);
    expect(cues(expired, revealed)).toEqual(['reveal']);
    expect(cues(revealed, run(revealed, { type: 'undo', at: at + 200 }))).toEqual(['buttons']);
  });

  it('для спецвопроса ждёт появления контента', () => {
    const pack = samplePack();
    const secret = question(100, 'Скрытый вопрос', { type: 'secret', priceRange: { min: 20, max: 95, step: 20 } });
    const standard = { kind: 'standard' as const, name: 'Раунд', themes: [{ name: 'Тема', questions: [secret] }] };
    const board = run(lobbyWith(2), { type: 'startGame', at: 0, pack: { ...pack, rounds: [standard] }, random: 0 },
      { type: 'next', at: 1 });
    const give = run(board, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 });
    const price = run(give, { type: 'giveSecret', at: 3, targetId: 'p2' });
    const visible = run(price, { type: 'choosePrice', at: 4, price: 95 });
    expect(cues(board, give)).toEqual([]);
    expect(cues(give, price)).toEqual([]);
    expect(cues(price, visible)).toEqual(['question']);
  });

  it('в финале озвучивает ответ игрока только после раскрытия и отдельно озвучивает итоги', () => {
    const before = run(started(2), { type: 'adjustScore', at: 1, playerId: 'p1', score: 400 },
      { type: 'adjustScore', at: 2, playerId: 'p2', score: 500 });
    const final = run(before, { type: 'skipRound', at: 10 });
    const questionShown = run(final, { type: 'groupStake', at: 11, playerId: 'p1', amount: 25 },
      { type: 'groupStake', at: 12, playerId: 'p2', amount: 25 });
    const judged = run(questionShown, { type: 'groupAnswer', at: 13, playerId: 'p1', text: 'Один' },
      { type: 'groupAnswer', at: 14, playerId: 'p2', text: 'Два' },
      { type: 'groupJudge', at: 15, playerId: 'p1', correct: false }, { type: 'groupJudge', at: 16, playerId: 'p2', correct: true });
    const first = run(judged, { type: 'next', at: 17 });
    const second = run(first, { type: 'next', at: 18 });
    const finished = run(second, { type: 'next', at: 19 });
    expect(cues(before, final)).toEqual(['final']);
    expect(cues(final, questionShown)).toEqual(['question']);
    expect(cues(questionShown, judged)).toEqual([]);
    expect(cues(judged, first)).toEqual(['reveal', 'wrong']);
    expect(cues(first, second)).toEqual(['reveal', 'correct']);
    expect(cues(second, finished)).toEqual(['results']);
    expect(cues(finished, finished)).toEqual([]);
  });
});
