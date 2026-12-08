import type { SpectatorView } from '../../../shared/game/index.ts';
import { ScoreList } from '@/features/buzzer/ScoreStrip';

function statusOf(view: SpectatorView): string {
  const { phase, players } = view;
  switch (phase.kind) {
    case 'lobby':
      return 'Начало игры ждёт ведущий.';
    case 'roundIntro':
      return `Раунд ${phase.round.index + 1}: ${phase.round.name}`;
    case 'board': {
      const chooser = players.find((player) => player.id === phase.chooserId)?.name;
      return chooser ? `${phase.round.name}. Выбирает ${chooser}` : `${phase.round.name}. Выбирают вопрос`;
    }
    case 'question':
      return `${phase.round.name}. ${phase.themeName} за ${phase.price}`;
    case 'finished':
      return 'Игра окончена.';
  }
}

/** Зритель: минимальный статус игры и счёт, без управления. Медиа и ответы в игре смотрят на общем экране. */
export function SpectatorGame({ view }: { view: SpectatorView }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col gap-5 p-6">
      <header>
        <p className="text-sm text-haze">Вы зритель</p>
        <h1 className="text-2xl leading-tight font-semibold break-words" role="status">
          {statusOf(view)}
        </h1>
      </header>
      <ScoreList players={view.players} />
    </main>
  );
}
