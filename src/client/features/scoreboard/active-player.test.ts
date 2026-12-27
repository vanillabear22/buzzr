import { describe, expect, it } from 'vitest';
import type { ScreenPhaseView } from '../../../shared/game/index.ts';
import { activePlayer } from './active-player.ts';

type Question = Extract<ScreenPhaseView, { kind: 'question' }>;

const question = (kind: Question['step']['kind']): Question => ({
  kind: 'question', frames: null, round: { index: 0, name: '1' }, board: { themes: [] }, chooserId: 'chooser',
  themeIndex: 0, questionIndex: 0, themeName: 'Тема', price: 100, step: { kind, reason: null }, excluded: [], timer: null,
  buzzes: [], answeringId: kind === 'answering' ? 'answerer' : null, nextId: null, solo: null, results: [], questionType: 'simple',
  secret: { targetId: 'receiver', theme: null, price: null, range: null },
  auction: { order: [], passed: [], bid: null, turnId: 'bidder', turnStartedAt: 0 },
  group: null, answerText: null, waitsForHost: false,
  content: [], options: [], answers: null, answerContent: null,
});

describe('activePlayer', () => {
  it.each([
    ['answering', 'answerer'], ['secretGive', 'chooser'], ['secretPrice', 'receiver'], ['stake', 'bidder'],
  ] as const)('на шаге %s ждут %s', (step, id) => {
    expect(activePlayer(question(step))?.id).toBe(id);
  });

  it('при чтении и открытых кнопках ни от кого одного не ждут', () => {
    expect(activePlayer(question('reading'))).toBeNull();
    expect(activePlayer(question('open'))).toBeNull();
  });
});
