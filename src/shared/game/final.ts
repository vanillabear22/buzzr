import type { Round } from '../pack/index.ts';
import type { Action } from './actions.ts';
import type { FinalPhase, Game, GameSettings, Phase, Player, State } from './state.ts';
import type { ReduceResult } from './result.ts';
import { answerText, checkAnswer, turnOrder } from './rules.ts';
import { FINAL_ANSWER_MAX_LENGTH } from './config.ts';

export function finalTimer(phase: FinalPhase, settings: GameSettings) {
  const step = phase.step;
  if (step.kind === 'judge' || step.kind === 'reveal') return null;
  const durations = {
    remove: settings.finalRemoveSec * 1000,
    stake: settings.finalStakeSec * 1000,
    answer: settings.finalAnswerSec * 1000,
  };
  return { startedAt: step.startedAt, durationMs: durations[step.kind] };
}

function remainingThemes(round: Round, removed: readonly number[]) {
  return round.themes.flatMap((theme, i) => theme.questions.length && !removed.includes(i) ? [i] : []);
}

export function enterFinal(round: Round, players: Player[], at: number): Phase {
  const participants = turnOrder(players.filter(p => p.score > 0), null);
  const themes = remainingThemes(round, []);
  const first = participants[0];
  if (!first || !themes.length) return { kind: 'finished' };
  const themeIndex = themes.length === 1 ? themes[0] ?? null : null;
  const stakeLimits = Object.fromEntries(players.filter(p => participants.includes(p.id)).map(p => [p.id, p.score]));
  return { kind: 'final', participants, removed: [], themeIndex, stakeLimits, stakes: {}, answers: {}, verdicts: {},
    revealOrder: [...participants], revealed: 0,
    step: themeIndex === null ? { kind: 'remove', turnId: first, startedAt: at } : { kind: 'stake', startedAt: at } };
}

type FinalAction = Extract<Action, { type: 'removeTheme' | 'finalStake' | 'finalAnswer' | 'finalJudge' | 'next' | 'timeout' }>;

export function playFinal(state: State, phase: FinalPhase, game: Game, action: FinalAction): ReduceResult {
  const wrong: ReduceResult = { ok: false, error: { code: 'wrong_phase' } };
  const change = (updates: Partial<FinalPhase>): ReduceResult =>
    ({ ok: true, state: { ...state, game, phase: { ...phase, ...updates } } });
  const { step, participants } = phase;
  const timer = finalTimer(phase, state.settings);
  const expired = timer !== null && action.at >= timer.startedAt + timer.durationMs;
  if (action.type === 'timeout' && !expired) return { ok: true, state };
  if (action.type !== 'timeout' && expired) return wrong;
  const theme = phase.themeIndex === null ? undefined : game.pack.rounds[game.roundIndex]?.themes[phase.themeIndex];
  const question = theme?.questions[0];
  if ('playerId' in action && !participants.includes(action.playerId)) {
    return { ok: false, error: { code: 'not_participant' } };
  }
  switch (step.kind) {
    case 'remove': {
      if (action.type !== 'timeout' && action.type !== 'removeTheme') return wrong;
      if (action.type === 'removeTheme' && action.by !== undefined && action.by !== step.turnId)
        return { ok: false, error: { code: 'not_your_turn' } };
      const round = game.pack.rounds[game.roundIndex];
      if (!round) return wrong;
      const themes = remainingThemes(round, phase.removed);
      const index = action.type === 'timeout' ? themes[Math.floor(action.random * themes.length)] : action.themeIndex;
      if (index === undefined || !themes.includes(index)) return wrong;
      const left = themes.filter(i => i !== index);
      const turnId = participants[(participants.indexOf(step.turnId) + 1) % participants.length] ?? step.turnId;
      return change({ removed: [...phase.removed, index], themeIndex: left.length === 1 ? left[0] ?? null : null,
        step: left.length === 1 ? { kind: 'stake', startedAt: action.at } : { kind: 'remove', turnId, startedAt: action.at } });
    }
    case 'stake': {
      if (action.type !== 'timeout' && action.type !== 'finalStake') return wrong;
      const stakes = { ...phase.stakes };
      if (action.type === 'finalStake') {
        const score = phase.stakeLimits[action.playerId] ?? state.players.find(p => p.id === action.playerId)?.score ?? 0;
        if (!Number.isInteger(action.amount) || action.amount < 1 || action.amount > score)
          return { ok: false, error: { code: 'invalid_stake' } };
        stakes[action.playerId] = action.amount;
      } else for (const id of participants) stakes[id] ??= 1;
      return change({ stakes, step: participants.every(id => stakes[id] !== undefined) ? { kind: 'answer', startedAt: action.at } : step });
    }
    case 'answer': {
      if (action.type !== 'timeout' && action.type !== 'finalAnswer') return wrong;
      const answers = { ...phase.answers };
      if (action.type === 'finalAnswer') {
        const text = action.text.trim();
        if (action.text.length > FINAL_ANSWER_MAX_LENGTH) return wrong;
        if (question?.options && !question.options.some(option => option.label === text)) return wrong;
        answers[action.playerId] = text;
      } else for (const id of participants) answers[id] ??= '';
      if (!participants.every(id => answers[id] !== undefined)) return change({ answers });
      const verdicts = { ...phase.verdicts };
      for (const id of participants) {
        const correct = question ? checkAnswer(question, answers[id] ?? '') : null;
        if (correct !== null) verdicts[id] = correct;
      }
      return change({ answers, verdicts, step: { kind: 'judge' } });
    }
    case 'judge':
      if (action.type === 'finalJudge') return change({ verdicts: { ...phase.verdicts, [action.playerId]: action.correct } });
      if (!participants.every(id => phase.verdicts[id] !== undefined)) return wrong;
      break;
    case 'reveal':
      break;
  }
  if (action.type !== 'next') return wrong;
  const id = phase.revealOrder[phase.revealed];
  if (!id) return { ok: true, state: { ...state, game, phase: { kind: 'finished' } } };
  const correct = phase.verdicts[id];
  const stake = phase.stakes[id] ?? 0;
  const players = state.players.map(p => p.id === id ? { ...p, score: p.score + (correct ? stake : -stake) } : p);
  const stats = game.stats[id] ?? { correct: 0, wrong: 0 };
  const key = correct ? 'correct' : 'wrong';
  const record = { playerId: id, round: game.roundIndex, theme: theme?.name ?? '', price: question?.price ?? 0,
    correct: correct === true, delta: correct ? stake : -stake, final: true as const, text: answerText(question, phase.answers[id] ?? '') };
  return { ok: true, state: { ...state, players, game: { ...game, answers: [...game.answers, record],
    stats: { ...game.stats, [id]: { ...stats, [key]: stats[key] + 1 } } },
    phase: { ...phase, step: { kind: 'reveal' }, revealed: phase.revealed + 1 } } };
}
