import type { Question } from '../pack/index.ts';
import { attitudeTo } from './attitude.ts';
import { finalAnswerShown } from './show.ts';
import type { State } from './state.ts';
import { toScreenView } from './views.ts';

/** Что знает ИИ-ведущий: то, что на общем экране, счёт, последние ответы и своё отношение к игрокам. */

const LAST_ANSWERS = 10;

const texts = (items: readonly { kind: string; text?: string }[]) => items.flatMap((item) => (item.kind === 'text' && item.text ? [item.text] : [])).join('\n');

/** Имена вместо id: модель путает случайные строки, а имена в комнате не повторяются. */
export function hostContext(state: State) {
  const { game } = state;
  const name = (id: string | null) => state.players.find((player) => player.id === id)?.name ?? null;
  return {
    screen: screenContext(state, name),
    players: state.players.map((player) => {
      const { value, note } = attitudeTo(state, player.id);
      return { name: player.name, score: player.score, online: player.connected, attitude: value, attitudeNote: note };
    }),
    lastAnswers: (game?.answers ?? []).slice(-LAST_ANSWERS).map(({ playerId, round, theme, price, correct, delta, cell, text }) => {
      const question: Question | undefined = cell && game?.pack.rounds[round]?.themes[cell.theme]?.questions[cell.question];
      return {
        player: name(playerId), theme, price, ...(question && { question: texts(question.content), correctAnswers: question.answers }),
        ...(text !== undefined && { answer: text }), correct, points: delta,
      };
    }),
  };
}
export type HostContext = ReturnType<typeof hostContext>;

function screenContext(state: State, name: (id: string | null) => string | null) {
  const { phase } = toScreenView(state, 0);
  switch (phase.kind) {
    case 'lobby':
    case 'finished':
      return { step: phase.kind };
    case 'roundIntro':
    case 'board':
      return {
        step: phase.kind, round: phase.round.name, turn: name(phase.chooserId),
        board: phase.board.themes.map((theme) => ({ theme: theme.name, prices: theme.cells.flatMap((cell) => (cell.played ? [] : [cell.price])) })),
      };
    case 'question':
      return {
        step: phase.step.kind, round: phase.round.name, turn: name(phase.chooserId), theme: phase.themeName, price: phase.price, type: phase.questionType,
        question: texts(phase.content), correctAnswers: phase.answers,
        results: phase.results.map(({ playerId, correct, delta, answer }) => ({ player: name(playerId), correct, points: delta, ...(answer !== undefined && { answer }) })),
      };
    case 'final':
      return {
        step: `final: ${phase.step.kind}`, theme: phase.themeName, question: texts(phase.content), correctAnswers: phase.answers,
        participants: phase.participants.map(name),
        results: phase.revealed.map(({ playerId, answer, stake, correct }) => ({ player: name(playerId), answer, stake, correct })),
      };
  }
}

/** Вопрос играют: от открытия до показа ответа, в финале — до раскрытия последнего. Ведущий в это время молчит. */
export function questionInPlay({ phase }: State): boolean {
  if (phase.kind === 'question') return phase.step.kind !== 'reveal';
  return phase.kind === 'final' && phase.step.kind !== 'remove' && phase.step.kind !== 'stake' && !finalAnswerShown(phase);
}

/** Событие, о котором ведущий может сказать реплику; `key` отличает его от прошлых событий партии. */
export function hostMoment(state: State): { kind: 'round' | 'reveal' | 'finished'; key: string } | null {
  const { phase, game } = state;
  if (!game) return null;
  if (phase.kind === 'roundIntro') return { kind: 'round', key: `round:${game.roundIndex}` };
  if (phase.kind === 'finished') return { kind: 'finished', key: 'finished' };
  if (phase.kind === 'question' && phase.step.kind === 'reveal') return { kind: 'reveal', key: `reveal:${game.roundIndex}:${phase.themeIndex}:${phase.questionIndex}` };
  return phase.kind === 'final' && finalAnswerShown(phase) ? { kind: 'reveal', key: `reveal:${game.roundIndex}:final` } : null;
}
