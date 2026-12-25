import answerTimeoutUrl from './assets/answerTimeout.mp3';
import buttonsUrl from './assets/buttons.mp3';
import buzzUrl from './assets/buzz.mp3';
import buzzTimeoutUrl from './assets/buzzTimeout.mp3';
import correctUrl from './assets/correct.mp3';
import finalUrl from './assets/final.mp3';
import gameUrl from './assets/game.mp3';
import questionUrl from './assets/question.mp3';
import resultsUrl from './assets/results.mp3';
import revealUrl from './assets/reveal.mp3';
import roundUrl from './assets/round.mp3';
import wrongUrl from './assets/wrong.mp3';
import type { GameSound } from './game-sound-cues.ts';

export const soundAssets: Record<GameSound, string> = {
  answerTimeout: answerTimeoutUrl,
  buttons: buttonsUrl,
  buzz: buzzUrl,
  buzzTimeout: buzzTimeoutUrl,
  correct: correctUrl,
  final: finalUrl,
  game: gameUrl,
  question: questionUrl,
  results: resultsUrl,
  reveal: revealUrl,
  round: roundUrl,
  wrong: wrongUrl,
};
