import type { SpectatorView } from '../../../shared/game/index.ts';
import { ScoreList } from '@/features/buzzer/ScoreStrip';
import { FinalStatus } from '@/features/bids/FinalStatus';
import { FinalThemes } from '@/features/bids/FinalThemes';
import { specialStatus } from '@/features/bids/status';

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
      return specialStatus(phase, players) || `${phase.round.name}. ${phase.themeName} за ${phase.price}`;
    case 'final':
      return `${phase.round.name}. Финал`;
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
      {view.phase.kind === 'final' && <><FinalStatus phase={view.phase} players={view.players} />
        {view.phase.step.kind === 'remove' && <FinalThemes themes={view.phase.themes} size="compact" />}
        {view.phase.content.map((item, i) => <p key={i}>{item.text}</p>)}
        {view.phase.answers && <p>Правильный ответ: {view.phase.answers.join(', ')}</p>}</>}
      <ScoreList players={view.players} />
    </main>
  );
}
