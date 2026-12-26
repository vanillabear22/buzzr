import type { AwaitRevealReason } from '../../../shared/game/index.ts';
import { m } from '../../i18n/index.ts';

/** Короткий статус шага «Перед показом ответа»: тот же смысл на экране и телефоне. */
export function awaitRevealText(reason: AwaitRevealReason | null): string {
  switch (reason) {
    case 'noBuzz':
      return m.common_no_answer();
    case 'allWrong':
      return m.common_all_wrong();
    case 'correct':
      return m.common_correct();
    case 'wrong':
      return m.common_wrong();
    case null:
      return '';
  }
}
