import type { AwaitRevealReason } from '../../../shared/game/index.ts';
import { m } from '../../i18n/index.ts';

/** Короткий статус шага «Перед показом ответа»: тот же смысл на экране, телефоне и у зрителя. */
export function awaitRevealText(reason: AwaitRevealReason | null): string {
  switch (reason) {
    case 'noBuzz':
      return m.game_await_no_buzz();
    case 'allWrong':
      return m.game_await_all_wrong();
    case 'correct':
      return m.game_await_correct();
    case 'wrong':
      return m.game_await_wrong();
    case null:
      return '';
  }
}
