import type { Pack, Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import { QUESTION_INTRO_MS } from './config.ts';
import { reduce, type ReduceResult } from './reduce.ts';
import { createLobby, DEFAULT_SETTINGS, type GameSettings, type State } from './state.ts';

/** Помощники для тестов игры: пакет-фикстура и применение серии действий. */

export function question(price: number, text: string, extra: Partial<Question> = {}): Question {
  return {
    price,
    type: 'simple',
    content: [{ kind: 'text', text, placement: 'screen' }],
    answerContent: [],
    answers: [`ответ ${text}`],
    wrongAnswers: ['не так'],
    authors: [],
    sources: [],
    ...extra,
  };
}

/**
 * Раунд 0: тема «А» (Q1 с картинкой и комментарием, Q2), тема «Б» (Q3). Раунд 1: финал.
 * Раунд 2: без вопросов. Раунд 3: один вопрос.
 */
export function samplePack(): Pack {
  return {
    formatVersion: 1,
    name: 'Пакет',
    authors: [],
    sources: [],
    tags: [],
    rounds: [
      {
        name: 'Раунд 1',
        kind: 'standard',
        themes: [
          {
            name: 'А',
            questions: [
              question(100, 'Q1', {
                content: [
                  { kind: 'text', text: 'Q1', placement: 'screen' },
                  { kind: 'image', src: 'Images/кот 1.jpg', placement: 'screen', waitForFinish: false },
                ],
                answerContent: [
                  { kind: 'text', text: 'пояснение', placement: 'screen' },
                  { kind: 'audio', src: 'Audio/a.mp3', placement: 'screen', waitForFinish: true, durationSec: 3 },
                ],
                comment: 'СЕКРЕТНЫЙ КОММЕНТАРИЙ',
                sources: ['ИСТОЧНИК'],
              }),
              question(200, 'Q2'),
            ],
          },
          { name: 'Б', questions: [question(100, 'Q3')] },
        ],
      },
      { name: 'Финал', kind: 'final', themes: [{ name: 'Ф', questions: [question(0, 'F')] }] },
      { name: 'Пустой', kind: 'standard', themes: [{ name: 'Нет', questions: [] }] },
      { name: 'Раунд 2', kind: 'standard', themes: [{ name: 'В', questions: [question(300, 'Q4')] }] },
    ],
  };
}

export function must(result: ReduceResult): State {
  if (!result.ok) throw new Error(`rule error: ${result.error.code}`);
  return result.state;
}

/** Применяет действия подряд; любое отклонённое правилами роняет тест. */
export function run(state: State, ...actions: Action[]): State {
  let current = state;
  for (const action of actions) current = must(reduce(current, action));
  return current;
}

/** Отсчёты без ожидания показа: сроки в тестах не зависят от длины текста. Сам показ проверяет show.test.ts. */
export const TEST_SETTINGS: GameSettings = { ...DEFAULT_SETTINGS, openButtons: 'host' };

/** Лобби с игроками p1..pN и выбранным пакетом. */
export function lobbyWith(count: number): State {
  let state: State = { ...createLobby('ABCD'), settings: TEST_SETTINGS };
  for (let i = 1; i <= count; i++) {
    state = run(state, { type: 'playerJoin', at: 0, playerId: `p${i}`, name: `Игрок${i}` });
  }
  return run(state, { type: 'selectPack', at: 0, pack: { id: 'pk', name: 'Пакет' } });
}

/** Случайные имена медиа `samplePack` на диске (packs, У3). */
const SAMPLE_MEDIA = { 'Images/кот 1.jpg': '0f1e2d3c.jpg', 'Audio/a.mp3': '4b5a6978.mp3' };

/** Игра началась: заставка раунда 1, ход у p1 (random = 0). */
export function started(count = 3): State {
  return run(lobbyWith(count), { type: 'startGame', at: 0, pack: samplePack(), media: SAMPLE_MEDIA, random: 0 });
}

/** Конец показа темы и цены у вопроса, выбранного в момент 2. */
export const introOver: Action = { type: 'timeout', at: 2 + QUESTION_INTRO_MS, random: 0 };

/** Игра с вопросом (themeIndex, questionIndex), шаг reading: вопрос уже показан. */
export function inQuestion(count = 3, themeIndex = 0, questionIndex = 0): State {
  return run(started(count), { type: 'next', at: 1 }, { type: 'pick', at: 2, themeIndex, questionIndex }, introOver);
}

/** Кнопки открыты в момент 1000. */
export function opened(count = 3): State {
  return run(inQuestion(count), { type: 'openButtons', at: 1000 });
}
