import { m } from '@/i18n';
import type { SpectatorView } from '../../../shared/game/index.ts';
import { ScoreList } from '@/features/buzzer/ScoreStrip';
import { FinalStatus } from '@/features/bids/FinalStatus';
import { FinalThemes } from '@/features/bids/FinalThemes';
import { specialStatus } from '@/features/bids/status';
import { awaitRevealText } from '@/features/question/await-reveal';
import { formatScore } from '@/lib/format';

function statusOf(view: SpectatorView): string {
  const { phase, players } = view;
  switch (phase.kind) {
    case 'lobby':
      return m.play_spectator_wait_host();
    case 'roundIntro':
      return m.play_spectator_round({ number: phase.round.index + 1, name: phase.round.name });
    case 'board': {
      const chooser = players.find((player) => player.id === phase.chooserId)?.name;
      return chooser ? m.play_spectator_chooser({ round: phase.round.name, name: chooser }) : m.play_spectator_choosing({ round: phase.round.name });
    }
    case 'question':
      if (phase.step.kind === 'awaitReveal') return awaitRevealText(phase.step.reason);
      return specialStatus(phase, players) || m.play_spectator_question({ round: phase.round.name, theme: phase.themeName, price: formatScore(phase.price) });
    case 'final':
      return m.play_spectator_final({ round: phase.round.name });
    case 'finished':
      return m.play_spectator_over();
  }
}

/** Зритель: минимальный статус игры и счёт, без управления. Медиа и ответы в игре смотрят на общем экране. */
export function SpectatorGame({ view }: { view: SpectatorView }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col gap-5 p-6">
      <header>
        <p className="text-sm text-haze">{m.play_spectator_label()}</p>
        <h1 className="text-2xl leading-tight font-semibold break-words" role="status">
          {statusOf(view)}
        </h1>
      </header>
      {view.phase.kind === 'final' && <><FinalStatus phase={view.phase} players={view.players} />
        {view.phase.step.kind === 'remove' && <FinalThemes themes={view.phase.themes} size="compact" />}
        {view.phase.content.map((item, i) => <p key={i}>{item.text}</p>)}
        {view.phase.answers && <p>{m.play_spectator_answers({ answers: view.phase.answers.join(', ') })}</p>}</>}
      <ScoreList players={view.players} />
    </main>
  );
}
