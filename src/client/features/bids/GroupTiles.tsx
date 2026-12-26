import { Check, X } from 'lucide-react';
import type { AnswerResultView, PlayerPublic } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { gridColumns } from '@/lib/ranking';
import { cn } from '@/lib/utils';
import { FitBox } from '@/ui/fit-box';
import { PlayerAvatar } from '@/ui/player-avatar';

const columns = (count: number) => ({ gridTemplateColumns: `repeat(${gridColumns(count)}, minmax(0, 1fr))` });

/** Плитки участников: кто уже сдал ставку или ответ (Fin-TV-Bets, Fin-TV-Answers). */
export function Submitted({ participants, players, done }: { participants: readonly string[]; players: readonly PlayerPublic[]; done: readonly string[] }) {
  return (
    <ul aria-label={m.game_final_participants()} style={columns(participants.length)} className="grid shrink-0 gap-3">
      {participants.map((id) => {
        const player = players.find((p) => p.id === id);
        const ready = done.includes(id);
        return (
          <li key={id} className={cn('flex min-w-0 items-center gap-3 rounded-[calc(var(--u)*20)] px-5 py-3.5', ready ? 'bg-muted' : 'bg-bar')}>
            {player && <PlayerAvatar name={player.name} color={player.color} className="size-14 text-[length:calc(var(--u)*24)]" />}
            <div className="flex h-14 min-w-0 flex-1 leading-[1.1] font-semibold">
              <FitBox maxHeight={0.57} maxWidth={0.2} className="flex-1">{player?.name ?? m.game_player_fallback()}</FitBox>
            </div>
            {ready ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[length:calc(var(--u)*26)]">
                <Check aria-hidden="true" strokeWidth={2.6} className="size-7" />
                {m.game_final_submitted()}
              </span>
            ) : (
              <span className="text-haze text-[length:calc(var(--u)*26)]">{m.game_final_waiting()}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Кто что написал в групповом вопросе без вариантов: на показе ответа, под правильным. */
export function GroupAnswers({ results, players }: { results: readonly AnswerResultView[]; players: readonly PlayerPublic[] }) {
  return (
    <ul aria-label={m.game_answers_aria()} style={columns(results.length)} className="grid shrink-0 gap-3 pt-6">
      {results.map(({ playerId, correct, answer }) => {
        const player = players.find((p) => p.id === playerId);
        const Icon = correct ? Check : X;
        return (
          <li key={playerId} className="flex h-[calc(var(--u)*110)] min-w-0 items-center gap-3 rounded-[calc(var(--u)*20)] bg-muted px-5 py-2.5">
            {player && <PlayerAvatar name={player.name} color={player.color} className="size-14 text-[length:calc(var(--u)*24)]" />}
            <FitBox maxHeight={0.36} maxWidth={0.16} className="h-full flex-1 leading-[1.15]">
              <span className="text-[0.7em] text-haze">{player?.name ?? m.game_player_fallback()}</span>
              <span className="font-semibold">{answer || m.game_no_answer()}</span>
            </FitBox>
            <Icon role="img" aria-label={correct ? m.game_correct_sr() : m.game_wrong_sr()} strokeWidth={3}
              className={cn('size-9 shrink-0', correct ? 'text-emerald-400' : 'text-destructive')} />
          </li>
        );
      })}
    </ul>
  );
}
