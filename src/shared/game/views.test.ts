import { describe, expect, it } from 'vitest';
import type { ContentItem } from '../pack/index.ts';
import { reduce } from './reduce.ts';
import { DEFAULT_SETTINGS, createLobby, type State } from './state.ts';
import { inQuestion, introOver, lobbyWith, opened, run, samplePack, started } from './testing.ts';
import { HostView, PlayerView, ScreenView, mediaUrl, screenMediaContent } from './views.ts';
import { toHostView, toPlayerView, toScreenView } from './views.ts';

const NOW = 5000;

function sample(): State {
  let state = createLobby('ABCD');
  const actions = [
    { type: 'playerJoin', at: 0, playerId: 'p1', name: 'Аня' },
    { type: 'playerJoin', at: 0, playerId: 'p2', name: 'Боря' },
    { type: 'selectPack', at: 0, pack: { id: 'pk', name: 'Пакет' } },
  ] as const;
  for (const action of actions) {
    const result = reduce(state, action);
    if (!result.ok) throw new Error(result.error.code);
    state = result.state;
  }
  return state;
}

function allViews(state: State) {
  return {
    host: toHostView(state, NOW),
    screen: toScreenView(state, NOW),
    player: toPlayerView(state, 'p1', NOW),
  };
}

describe('views в лобби', () => {
  it('хост видит всех и пакет', () => {
    const view = toHostView(sample(), NOW);
    expect(HostView.parse(view)).toEqual(view);
    expect(view.serverNow).toBe(NOW);
    expect(view.canUndo).toBe(false);
    expect(view.players).toHaveLength(2);
    expect(view.pack).toEqual({ id: 'pk', name: 'Пакет' });
  });

  it('экран видит лобби', () => {
    const view = toScreenView(sample(), NOW);
    expect(ScreenView.parse(view)).toEqual(view);
  });

  it('игрок видит себя и список', () => {
    const view = toPlayerView(sample(), 'p2', NOW);
    expect(view).not.toBeNull();
    expect(PlayerView.parse(view)).toEqual(view);
    expect(view?.me.name).toBe('Боря');
    expect(view?.players.map((p) => p.name)).toEqual(['Аня', 'Боря']);
  });

  it('неизвестный игрок → null', () => {
    expect(toPlayerView(sample(), 'nope', NOW)).toBeNull();
  });

  it('токены не попадают ни в одно представление', () => {
    // токены живут вне State (RoomService); проверяем, что в представлениях нет ни ключей token, ни значений
    const state = sample();
    const tainted = { ...state, hostToken: 'SECRET-HOST', players: state.players.map((p) => ({ ...p, token: 'SECRET-P' })) };
    for (const view of Object.values(allViews(tainted as State))) {
      expect(JSON.stringify(view)).not.toMatch(/token|SECRET/i);
    }
  });

  it('представления не делят ссылки с состоянием', () => {
    const state = sample();
    const view = toHostView(state, NOW);
    expect(view.players[0]).not.toBe(state.players[0]);
    expect(view.pack).not.toBe(state.pack);
  });

  it('pack: null остаётся null', () => {
    expect(toScreenView(createLobby('ABCD'), NOW).pack).toBeNull();
  });
});

describe('views в игре', () => {
  const firstText = { kind: 'text', text: 'Условие', placement: 'screen' } as const;
  const laterText = { kind: 'text', text: 'Отложенная подсказка', placement: 'replic' } as const;

  function expectPublicText(state: State, expected: readonly (typeof firstText | typeof laterText)[]) {
    const player = PlayerView.parse(toPlayerView(state, 'p1', NOW));
    expect(player.phase).toMatchObject({ texts: expected.map(item => item.text) });
  }

  it('срез текста только на чтении: после открытия кнопок игрок видит весь текст', () => {
    const pack = samplePack();
    const first = pack.rounds[0]!.themes[0]!.questions[0]!;
    const stagedContent: ContentItem[] = [
      { kind: 'html', src: 'Html/skip.html', placement: 'screen', waitForFinish: true },
      firstText,
      { kind: 'audio', src: 'Audio/hint.mp3', placement: 'background', waitForFinish: true },
      laterText,
    ];
    first.content = stagedContent;
    const reading = run(lobbyWith(1), { type: 'startGame', at: 0, pack, random: 0 },
      { type: 'next', at: 1 }, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 }, introOver);

    expectPublicText(reading, [firstText]);
    expect(toHostView(reading, NOW).phase).toMatchObject({ content: stagedContent });
    expect(toScreenView(reading, NOW).phase).toMatchObject({ content: stagedContent });
    const open = run(reading, { type: 'openButtons', at: 3 });
    expectPublicText(open, [firstText, laterText]);
    expectPublicText(run(open, { type: 'reveal', at: 4 }), [firstText, laterText]);
  });

  it('финал: на ответе и проверке игрок видит весь текст', () => {
    const pack = samplePack();
    const first = pack.rounds[0]!.themes[0]!.questions[0]!;
    pack.rounds[0]!.themes = [{ name: 'Пробный вопрос', questions: [first] }];
    const final = pack.rounds[1]!.themes[0]!.questions[0]!;
    const stagedContent: ContentItem[] = [{ ...firstText, durationSec: 2, waitForFinish: true }, laterText];
    final.content = stagedContent;
    const stake = run(lobbyWith(1), { type: 'startGame', at: 0, pack, random: 0 },
      { type: 'adjustScore', at: 1, playerId: 'p1', score: 100 }, { type: 'next', at: 2 },
      { type: 'pick', at: 3, themeIndex: 0, questionIndex: 0 }, { type: 'reveal', at: 4 }, { type: 'next', at: 5 });
    expectPublicText(stake, []);
    const answer = run(stake, { type: 'groupStake', at: 6, playerId: 'p1', amount: 10 });
    expectPublicText(answer, [firstText, laterText]);
    expect(toScreenView(answer, NOW).phase).toMatchObject({ content: stagedContent });
    expect(toHostView(answer, NOW).phase).toMatchObject({ content: stagedContent });
    const judge = run(answer, { type: 'groupAnswer', at: 7, playerId: 'p1', text: 'Ответ' });
    expectPublicText(judge, [firstText, laterText]);
    const reveal = run(judge, { type: 'groupJudge', at: 8, playerId: 'p1', correct: true }, { type: 'next', at: 9 });
    expectPublicText(reveal, [firstText, laterText]);
  });

  it('roundIntro и board: раунд, табло, ход; у игрока myTurn', () => {
    const intro = toScreenView(started(), NOW);
    expect(ScreenView.parse(intro)).toEqual(intro);
    expect(intro.phase).toMatchObject({ kind: 'roundIntro', round: { index: 0, name: 'Раунд 1' }, chooserId: 'p1' });
    const board = run(started(), { type: 'next', at: 1 }, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 }, { type: 'reveal', at: 3 }, { type: 'next', at: 4 });
    const host = toHostView(board, NOW);
    expect(HostView.parse(host)).toEqual(host);
    expect(host.canUndo).toBe(true);
    expect(host.phase).toMatchObject({
      kind: 'board',
      board: {
        themes: [
          { name: 'А', cells: [{ questionIndex: 0, price: 100, played: true }, { questionIndex: 1, price: 200, played: false }] },
          { name: 'Б', cells: [{ questionIndex: 0, price: 100, played: false }] },
        ],
      },
    });
    expect(toPlayerView(board, 'p1', NOW)?.phase).toMatchObject({ kind: 'board', myTurn: true });
    expect(toPlayerView(board, 'p2', NOW)?.phase).toMatchObject({ kind: 'board', myTurn: false });
  });

  it('хост видит всё о вопросе', () => {
    const view = toHostView(inQuestion(), NOW);
    expect(HostView.parse(view)).toEqual(view);
    expect(view.phase).toMatchObject({
      kind: 'question',
      type: 'simple',
      themeName: 'А',
      price: 100,
      step: { kind: 'reading' },
      comment: 'СЕКРЕТНЫЙ КОММЕНТАРИЙ',
      sources: ['ИСТОЧНИК'],
      answers: ['ответ Q1'],
      wrongAnswers: ['не так'],
    });
    expect(JSON.stringify(view.phase)).toContain('Images/кот 1.jpg');
  });

  it('экран до reveal: ни ответов, ни комментария, ни ответного контента; медиа с url', () => {
    const view = toScreenView(inQuestion(), NOW);
    expect(ScreenView.parse(view)).toEqual(view);
    const json = JSON.stringify(view);
    for (const secret of ['ответ Q1', 'СЕКРЕТНЫЙ', 'ИСТОЧНИК', 'не так', 'пояснение', 'a.mp3']) {
      expect(json).not.toContain(secret);
    }
    expect(view.phase).toMatchObject({
      kind: 'question',
      answers: null,
      answerContent: null,
      content: [
        { kind: 'text' },
        { kind: 'image', src: 'Images/кот 1.jpg', url: '/media/pk/0f1e2d3c.jpg' },
      ],
    });
  });

  it('сначала тема и цена: вопроса нет ни у экрана, ни у игрока, потом он приходит обоим сразу', () => {
    const intro = run(started(), { type: 'next', at: 1 }, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 });
    const title = { step: { kind: 'reading' }, themeName: 'А', price: 100 };
    expect(toScreenView(intro, NOW)).toMatchObject({ mediaContext: null, phase: { ...title, content: [] } });
    expect(toPlayerView(intro, 'p1', NOW)?.phase).toMatchObject({ ...title, texts: [] });
    expect(JSON.stringify([toScreenView(intro, NOW), toPlayerView(intro, 'p1', NOW)])).not.toMatch(/Q1|Images/);
    expect(toHostView(intro, NOW).phase).toMatchObject({ content: [{ text: 'Q1' }, { kind: 'image' }] });

    expect(run(intro, { type: 'timeout', at: 1501, random: 0 })).toBe(intro);
    for (const shown of [run(intro, introOver), run(intro, { type: 'openButtons', at: 500 })]) {
      expect(toScreenView(shown, NOW).phase).toMatchObject({ content: [{ text: 'Q1' }, { kind: 'image' }] });
      expect(toPlayerView(shown, 'p1', NOW)?.phase).toMatchObject({ texts: ['Q1'] });
    }
  });

  it('экран на reveal: ответы и answerContent, но не comment, wrongAnswers, sources', () => {
    const view = toScreenView(run(inQuestion(), { type: 'reveal', at: 5 }), NOW);
    const json = JSON.stringify(view);
    expect(json).toContain('ответ Q1');
    expect(json).toContain('пояснение');
    expect(json).toContain('/media/pk/4b5a6978.mp3');
    for (const secret of ['СЕКРЕТНЫЙ', 'ИСТОЧНИК', 'не так']) expect(json).not.toContain(secret);
  });

  it('параметры показа текста получает общий экран, а игрок получает только текст', () => {
    const pack = samplePack();
    const question = pack.rounds[0]!.themes[0]!.questions[0]!;
    const item = { kind: 'text', text: 'Подсказка', placement: 'replic', durationSec: 2, waitForFinish: false } as const;
    question.content = [item];
    const state = run(
      lobbyWith(2),
      { type: 'startGame', at: 0, pack, random: 0 },
      { type: 'next', at: 1 },
      { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 },
      introOver,
    );

    const screen = toScreenView(state, NOW);
    expect(ScreenView.parse(screen).phase).toMatchObject({ content: [item] });
    expect(toPlayerView(state, 'p1', NOW)?.phase).toMatchObject({ texts: ['Подсказка'] });
    expect(JSON.stringify(toPlayerView(state, 'p1', NOW))).not.toMatch(/durationSec|waitForFinish/);
  });

  it('игрок: только тексты, ответы только на reveal, без медиа и комментария', () => {
    const before = toPlayerView(inQuestion(), 'p1', NOW);
    expect(PlayerView.parse(before)).toEqual(before);
    expect(before?.phase).toMatchObject({ kind: 'question', texts: ['Q1'], answers: null, button: 'closed' });
    expect(JSON.stringify(before)).not.toMatch(/Images|image|ответ Q1|СЕКРЕТНЫЙ|не так/);
    const after = toPlayerView(run(inQuestion(), { type: 'reveal', at: 5 }), 'p1', NOW);
    expect(after?.phase).toMatchObject({ answers: ['ответ Q1'] });
    expect(JSON.stringify(after)).not.toMatch(/СЕКРЕТНЫЙ|Images|не так|пояснение/);
  });

  it('таймер: open без нажатий, answering; нет на других шагах', () => {
    const open = toScreenView(opened(), NOW);
    expect(open.phase).toMatchObject({ step: { kind: 'open' }, timer: { startedAt: 1000, durationMs: DEFAULT_SETTINGS.buzzSec * 1000 } });
    const answering = run(opened(), { type: 'buzz', at: 1100, playerId: 'p1' }, { type: 'buzz', at: 1110, playerId: 'p2' });
    expect(toScreenView(answering, NOW).phase).toMatchObject({ timer: null });
    const judging = run(answering, { type: 'timeout', at: 1200, random: 0 });
    expect(toScreenView(judging, NOW).phase).toMatchObject({
      step: { kind: 'answering' },
      answeringId: 'p1',
      timer: { startedAt: 1200, durationMs: DEFAULT_SETTINGS.answerSec * 1000 },
      buzzes: [
        { playerId: 'p1', lagMs: 0 },
        { playerId: 'p2', lagMs: 10 },
      ],
    });
    expect(toScreenView(inQuestion(), NOW).phase).toMatchObject({ timer: null, buzzes: [] });
  });

  it('кнопка игрока: closed, open, pressed, answering, excluded', () => {
    const button = (state: State, id: string, now = NOW) => {
      const phase = toPlayerView(state, id, now)?.phase;
      return phase?.kind === 'question' ? phase.button : undefined;
    };
    const early = run(inQuestion(), { type: 'buzz', at: 100, playerId: 'p2' });
    expect(button(early, 'p2')).toBe('closed');
    expect(toScreenView(early, NOW).phase).not.toHaveProperty('falseStarts');
    expect(toHostView(early, NOW).phase).not.toHaveProperty('falseStarts');
    const open = run(early, { type: 'openButtons', at: 1000 });
    expect(button(open, 'p2', 1001)).toBe('open');
    expect(button(open, 'p1', 1001)).toBe('open');
    const pressed = run(open, { type: 'buzz', at: 2100, playerId: 'p1' });
    expect(button(pressed, 'p1')).toBe('pressed');
    const answering = run(pressed, { type: 'timeout', at: 2200, random: 0 }, { type: 'buzz', at: 2250, playerId: 'p3' });
    expect(button(answering, 'p1')).toBe('answering');
    expect(button(answering, 'p3')).toBe('pressed');
    expect(button(answering, 'p2')).toBe('closed');
    const wrong = run(answering, { type: 'judge', at: 3000, correct: false });
    expect(button(wrong, 'p1')).toBe('excluded');
    expect(button(wrong, 'p3')).toBe('open');
    expect(button(run(wrong, { type: 'reveal', at: 3100 }), 'p1')).toBe('excluded');
    expect(button(run(inQuestion(), { type: 'reveal', at: 3100 }), 'p1')).toBe('closed');
  });

  it('finished: stats каждого игрока', () => {
    const state = run(started(), { type: 'skipRound', at: 1 }, { type: 'skipRound', at: 2 });
    const view = toScreenView(state, NOW);
    expect(view.phase).toEqual({
      kind: 'finished',
      stats: { p1: { correct: 0, wrong: 0 }, p2: { correct: 0, wrong: 0 }, p3: { correct: 0, wrong: 0 } },
    });
    expect(toPlayerView(state, 'p1', NOW)?.phase.kind).toBe('finished');
    expect(toHostView(state, NOW).phase.kind).toBe('finished');
  });

  it('состояние в игре без game → ошибка', () => {
    const broken = { ...started(), game: null };
    expect(() => toHostView(broken, NOW)).toThrow();
  });
});

describe('контекст воспроизведения', () => {
  const clip = { kind: 'audio', src: 'Audio/clip.mp3', placement: 'screen', waitForFinish: true } as const;

  it('различает вопрос и ответ с одинаковым клипом и не меняется вместе с таймером', () => {
    const pack = samplePack();
    const question = pack.rounds[0]!.themes[0]!.questions[0]!;
    question.content.push(clip);
    question.answerContent = [clip];
    const reading = run(lobbyWith(1), { type: 'startGame', at: 0, pack, random: 0 },
      { type: 'next', at: 1 }, { type: 'pick', at: 2, themeIndex: 0, questionIndex: 0 }, introOver);
    const open = run(reading, { type: 'openButtons', at: 3 });
    const reveal = run(open, { type: 'reveal', at: 4 });
    const readingView = toScreenView(reading, NOW);
    const revealView = toScreenView(reveal, NOW);

    expect(readingView.mediaContext).not.toBeNull();
    expect(toHostView(reading, NOW).mediaContext).toBe(readingView.mediaContext);
    expect(toScreenView(open, NOW + 1000).mediaContext).toBe(readingView.mediaContext);
    expect(screenMediaContent(readingView.phase)[2]).toMatchObject(clip);
    expect(revealView.mediaContext).not.toBeNull();
    expect(revealView.mediaContext).not.toBe(readingView.mediaContext);
    expect(toHostView(reveal, NOW).mediaContext).toBe(revealView.mediaContext);
    expect(screenMediaContent(revealView.phase)[0]).toMatchObject(clip);
    expect(toPlayerView(reveal, 'p1', NOW)).not.toHaveProperty('mediaContext');
  });

  it.each([{ answerContent: [] }, { answerContent: [clip] }])('управляет только показанным контентом финала ($answerContent)', ({ answerContent }) => {
    const pack = samplePack();
    const round = pack.rounds[0]!;
    round.themes = [{ name: 'Тема', questions: [round.themes[0]!.questions[0]!] }];
    const final = pack.rounds[1]!.themes[0]!.questions[0]!;
    const questionClip = { ...clip, src: 'Audio/final-question.mp3' };
    final.content = [questionClip];
    final.answerContent = answerContent;
    const stake = run(lobbyWith(1), { type: 'startGame', at: 0, pack, random: 0 },
      { type: 'adjustScore', at: 1, playerId: 'p1', score: 100 }, { type: 'next', at: 2 },
      { type: 'pick', at: 3, themeIndex: 0, questionIndex: 0 }, { type: 'reveal', at: 4 }, { type: 'next', at: 5 });
    const answer = run(stake, { type: 'groupStake', at: 6, playerId: 'p1', amount: 10 });
    const reveal = run(answer, { type: 'groupAnswer', at: 7, playerId: 'p1', text: 'Ответ' },
      { type: 'groupJudge', at: 8, playerId: 'p1', correct: true }, { type: 'next', at: 9 });
    const answerView = toScreenView(answer, NOW);
    const revealView = toScreenView(reveal, NOW);

    expect(toScreenView(stake, NOW).mediaContext).toBeNull();
    expect(answerView.mediaContext).not.toBeNull();
    expect(answerView.phase).toMatchObject({ answerContent: null });
    expect(toHostView(answer, NOW).phase).toMatchObject({ answerContent });
    expect(screenMediaContent(answerView.phase)[0]).toMatchObject(questionClip);
    expect(toHostView(reveal, NOW).mediaContext).toBe(revealView.mediaContext);
    if (answerContent.length) {
      expect(revealView.mediaContext).not.toBe(answerView.mediaContext);
      expect(screenMediaContent(revealView.phase)[0]).toMatchObject(clip);
    } else {
      expect(revealView.mediaContext).toBe(answerView.mediaContext);
      expect(screenMediaContent(revealView.phase)[0]).toMatchObject(questionClip);
    }
  });
});

describe('mediaUrl', () => {
  it('адрес из случайного имени, исходный путь в адрес не попадает', () => {
    expect(mediaUrl('pk', 'ab#.png')).toBe('/media/pk/ab%23.png');
    const host = toHostView(inQuestion(), NOW);
    expect(host.phase).toMatchObject({ content: [{ kind: 'text' }, { url: '/media/pk/0f1e2d3c.jpg' }],
      answerContent: [{ kind: 'text' }, { url: '/media/pk/4b5a6978.mp3' }] });
  });

  it('медиа без имени в media.json — пустой адрес', () => {
    const state = inQuestion();
    const view = toScreenView({ ...state, game: { ...state.game!, media: {} } }, NOW);
    expect(view.phase).toMatchObject({ content: [{ kind: 'text' }, { url: '' }] });
  });
});

describe('счёт при скрытом табло (У1)', () => {
  const hidden = (state: State): State => ({ ...state, settings: { ...state.settings, showPlayerScores: false } });

  it('экран без счёта, игрок — только свой, ведущий — все', () => {
    const state = hidden(run(started(), { type: 'adjustScore', at: 1, playerId: 'p2', score: 300 }));
    expect(toScreenView(state, NOW).players.map((p) => p.score)).toEqual([null, null, null]);
    const phone = PlayerView.parse(toPlayerView(state, 'p2', NOW));
    expect(phone.players.map((p) => p.score)).toEqual([null, 300, null]);
    expect(phone.me.score).toBe(300);
    expect(toHostView(state, NOW).players.map((p) => p.score)).toEqual([0, 300, 0]);
  });

  it('в итогах счёт виден всем', () => {
    const state = hidden(started());
    const finished: State = { ...state, phase: { kind: 'finished' } };
    expect(toScreenView(finished, NOW).players.every((p) => p.score === 0)).toBe(true);
  });
});

describe('итоги ответов во views', () => {
  it('results есть у всех ролей и совпадают', () => {
    const state = run(opened(), { type: 'buzz', at: 1100, playerId: 'p1' }, { type: 'timeout', at: 1100 + 5000, random: 0 },
      { type: 'judge', at: 7000, correct: false });
    const expected = [{ playerId: 'p1', correct: false, delta: -100 }];
    const views = allViews(state);
    for (const view of Object.values(views)) expect(view?.phase).toMatchObject({ results: expected });
    expect(HostView.parse(views.host)).toEqual(views.host);
    expect(PlayerView.parse(views.player)).toEqual(views.player);
  });
});
