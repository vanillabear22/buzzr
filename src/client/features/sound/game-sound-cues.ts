import type { ScreenPhaseView } from '../../../shared/game/index.ts';

export type GameSound =
  | 'game' | 'round' | 'question' | 'buttons' | 'buzz'
  | 'correct' | 'wrong' | 'buzzTimeout' | 'answerTimeout' | 'reveal' | 'final' | 'results';

type QuestionPhase = Extract<ScreenPhaseView, { kind: 'question' }>;
type FinalPhase = Extract<ScreenPhaseView, { kind: 'final' }>;

function hasQuestionContent(phase: QuestionPhase | FinalPhase | null): boolean {
  return phase?.content.some((item) => item.kind !== 'html') ?? false;
}

/** Вопрос выбран: показаны тема и цена или уже сам вопрос. Кот и аукцион — только когда дошло до вопроса. */
function questionStarted(phase: QuestionPhase | null): boolean {
  return phase?.step.kind === 'reading' || hasQuestionContent(phase);
}

function questionSounds(previous: ScreenPhaseView, current: QuestionPhase, sounds: GameSound[]): void {
  const sameQuestion = previous.kind === 'question' && previous.round.index === current.round.index &&
    previous.themeIndex === current.themeIndex && previous.questionIndex === current.questionIndex;
  const before = sameQuestion ? previous : null;

  if (current.step.kind !== 'reveal' && questionStarted(current) && !questionStarted(before)) sounds.push('question');

  // «для всех» раскрывается весь сразу: хватает сигнала показа ответа; ставка всех — по одному
  if (before && (!current.group || current.group.staked)) {
    for (const result of current.results.slice(before.results.length)) sounds.push(result.correct ? 'correct' : 'wrong');
  }

  if (current.step.kind === 'open' && (before?.step.kind !== 'open' ||
    (current.timer !== null && current.timer.startedAt !== before.timer?.startedAt))) sounds.push('buttons');
  if (current.buzzTimedOut && before?.step.kind === 'open' && !before.buzzTimedOut) sounds.push('buzzTimeout');
  if (current.buzzes.length > 0 && !before?.buzzes.length) sounds.push('buzz');
  if (before && before.step.kind !== 'reveal' && current.step.kind === 'reveal') sounds.push('reveal');
}

function finalSounds(previous: ScreenPhaseView, current: FinalPhase, sounds: GameSound[]): void {
  const before = previous.kind === 'final' && previous.round.index === current.round.index ? previous : null;
  if (!before) sounds.push('final');
  if (current.step.kind === 'answer' && hasQuestionContent(current) && !hasQuestionContent(before)) sounds.push('question');
  if (before) {
    for (const result of current.revealed.slice(before.revealed.length)) sounds.push('reveal', result.correct ? 'correct' : 'wrong');
  }
}

/** Сигналы по двум кадрам общего экрана. Первый кадр задаёт исходное состояние без звука. */
export function gameSoundCues(previous: ScreenPhaseView | null, current: ScreenPhaseView | null): GameSound[] {
  if (!previous || !current || current.kind === 'lobby' || previous.kind === 'finished') return [];

  const sounds: GameSound[] = [];
  if (previous.kind === 'lobby') sounds.push('game');
  switch (current.kind) {
    case 'roundIntro':
      if (previous.kind !== 'roundIntro' || previous.round.index !== current.round.index) sounds.push('round');
      break;
    case 'question':
      questionSounds(previous, current, sounds);
      break;
    case 'final':
      finalSounds(previous, current, sounds);
      break;
    case 'finished':
      sounds.push('results');
      break;
  }
  return sounds;
}
