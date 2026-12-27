import type { AnswerResultView, PlayerPublic } from '../../../shared/game/index.ts';
import { m } from '@/i18n';

/** Почему модель так оценила ответы. До показа ответа видно только в открытой карточке: причина его выдаёт. */
export function VerdictReasons({ results, players }: { results: readonly AnswerResultView[]; players: readonly PlayerPublic[] }) {
  const explained = results.filter((result) => result.reason);
  if (explained.length === 0) return null;
  return (
    <section aria-label={m.host_verdict_reasons()} className="flex shrink-0 flex-col gap-2 rounded-xl bg-stage px-6 py-4">
      <h3 className="text-xs text-haze">{m.host_verdict_reasons()}</h3>
      {explained.map((result, index) => (
        <p key={index} className="text-[15px] leading-snug wrap-anywhere">
          {players.find((player) => player.id === result.playerId)?.name ?? m.common_player_fallback()}, «{result.answer}»: <span className="text-haze">{result.reason}</span>
        </p>
      ))}
    </section>
  );
}
