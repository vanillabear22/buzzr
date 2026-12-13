import type { Question } from '../pack/index.ts';
import type { Action } from './actions.ts';
import type { ReduceResult } from './result.ts';
import type { Game, Phase, State, Step } from './state.ts';
import { acceptsPrice, canOutbid, secretPriceRange, secretTargets, stakeOptions, turnOrder } from './rules.ts';

type QuestionPhase = Extract<Phase, { kind: 'question' }>;
type SpecialAction = Extract<Action, { type: 'giveSecret' | 'choosePrice' | 'stake' | 'timeout' }>;

export function initialStep(state: State, question: Question, chooserId: string, at: number): Step {
  if (question.type.startsWith('secret')) return { kind: 'secretGive' };
  if (question.type === 'stake') return { kind: 'stake', order: turnOrder(state.players, chooserId),
    bid: null, passed: [], turnId: chooserId, turnStartedAt: at };
  const { openButtons, openDelaySec } = state.settings;
  if (openButtons === 'auto' && openDelaySec === 0) return { kind: 'open', openedAt: at, falseStarts: {}, buzzes: [] };
  return { kind: 'reading', startedAt: at, falseStarts: {} };
}

export function playSpecial(state: State, phase: QuestionPhase, game: Game, action: SpecialAction): ReduceResult {
  const wrong: ReduceResult = { ok: false, error: { code: 'wrong_phase' } };
  const question = game.pack.rounds[game.roundIndex]?.themes[phase.themeIndex]?.questions[phase.questionIndex];
  if (!question) return wrong;
  const { step } = phase;
  const change = (newPhase: QuestionPhase): ReduceResult => ({ ok: true, state: { ...state, game, phase: newPhase } });
  const assign = (playerId: string, amount: number): ReduceResult => {
    const solo = { playerId, win: amount, lose: amount };
    // как после верного ответа: следующий вопрос выбирает получатель; статистика не меняется — он не отвечал
    if (question.type === 'secretNoQuestion') return { ok: true, state: { ...state, game: { ...game, chooserId: playerId },
      players: state.players.map(p => p.id === playerId ? { ...p, score: p.score + amount } : p),
      phase: { ...phase, solo, results: [...phase.results, { playerId, correct: true, delta: amount }],
        step: { kind: 'reveal' } } } };
    return change({ ...phase, solo, step: { kind: 'answering', playerId, startedAt: action.at, buzzes: [] } });
  };
  const turn = step.kind === 'secretGive' ? game.chooserId : step.kind === 'secretPrice' ? step.playerId : step.kind === 'stake' ? step.turnId : null;
  if ('by' in action && action.by !== undefined && action.by !== turn)
    return { ok: false, error: { code: 'not_your_turn' } };
  if (step.kind === 'secretGive' && action.type === 'giveSecret') {
    if (!secretTargets(state.players, question, game.chooserId).includes(action.targetId))
      return { ok: false, error: { code: 'invalid_target' } };
    const range = secretPriceRange(question);
    return range.min === range.max ? assign(action.targetId, range.min)
      : change({ ...phase, step: { kind: 'secretPrice', playerId: action.targetId } });
  }
  if (step.kind === 'secretPrice' && action.type === 'choosePrice') {
    if (!acceptsPrice(secretPriceRange(question), action.price))
      return { ok: false, error: { code: 'invalid_price' } };
    return assign(step.playerId, action.price);
  }
  if (step.kind !== 'stake' || (action.type !== 'stake' && action.type !== 'timeout')) return wrong;
  const expired = action.at >= step.turnStartedAt + state.settings.stakeSec * 1000;
  if (action.type === 'timeout' && !expired) return { ok: true, state };
  if (action.type === 'stake' && expired) return wrong;
  const offer = action.type === 'stake' ? action.bid : step.bid ? { kind: 'pass' as const } : { kind: 'raise' as const, amount: question.price };
  const scoreOf = (id: string) => state.players.find(p => p.id === id)?.score ?? 0;
  const score = scoreOf(step.turnId);
  const opts = stakeOptions(score, step.bid, question.price);
  const invalid: ReduceResult = { ok: false, error: { code: 'invalid_bid' } };
  let bid = step.bid;
  const passed = [...step.passed];
  if (offer.kind === 'pass') {
    if (!opts.canPass) return invalid;
    passed.push(step.turnId);
  } else {
    const amount = offer.kind === 'allIn' ? score : offer.amount;
    if (offer.kind === 'allIn' ? !opts.canAllIn : amount < opts.minRaise || amount > opts.max) return invalid;
    bid = { playerId: step.turnId, amount, allIn: offer.kind === 'allIn' || (amount > 0 && amount === score) };
  }
  if (!bid) return invalid;
  const idx = step.order.indexOf(step.turnId);
  const order = [...step.order.slice(idx + 1), ...step.order.slice(0, idx + 1)];
  for (const id of order) {
    if (id !== bid.playerId && !passed.includes(id) && !canOutbid(scoreOf(id), bid)) passed.push(id);
  }
  const next = order.find(id => id !== bid.playerId && !passed.includes(id));
  return next ? change({ ...phase, step: { ...step, turnId: next, turnStartedAt: action.at, passed, bid } })
    : assign(bid.playerId, bid.amount);
}
