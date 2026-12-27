import type { HostView } from '../../../shared/game/index.ts';

/** Вопрос, который сейчас на пульте: на следующем карточка снова закрыта. `null` — вопроса нет. */
export function cardKey({ phase }: Pick<HostView, 'phase'>): string | null {
  if (phase.kind === 'final') return `${phase.round.index}:final`;
  return phase.kind === 'question' ? `${phase.round.index}:${phase.themeIndex}:${phase.questionIndex}` : null;
}

/**
 * При автоведущем за ноутбуком может сидеть игрок, поэтому вопрос и ответы закрыты, пока их не откроют.
 * `opened` — `cardKey` вопроса, который открыли.
 */
export function cardClosed(view: Pick<HostView, 'phase' | 'hostMode'>, opened: string | null): boolean {
  const key = cardKey(view);
  return view.hostMode === 'auto' && key !== null && key !== opened;
}
