import { useState } from 'react';
import { m } from '@/i18n';
import type { AnswerRecord, GameSummary } from '../../../shared/game/index.ts';
import { describeError } from '@/lib/ack';
import { formatDelta, formatScore } from '@/lib/format';
import { useCallEffect } from '@/lib/hooks/use-call-effect';
import { call } from '@/lib/socket';
import { PlayerName } from '@/ui/player-dot';
import { ProcessStatus } from '@/ui/process-status';
import { groupAnswers, pointsByPlayer } from './game-log.ts';

const signed = (delta: number) => (delta === 0 ? '0' : formatDelta(delta));

/** Ход партии из истории: кто что ответил, по раундам и вопросам. Лог запрашивается при открытии партии. */
export function GameLog({ game, ready }: { game: GameSummary; ready: boolean }) {
  const [answers, setAnswers] = useState<AnswerRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useCallEffect(
    () => (ready && !answers ? call('host:historyGame', { id: game.id }) : null),
    {
      onResult: ({ answers }) => { setAnswers(answers); setError(null); },
      onError: (error) => setError(describeError(error)),
    },
    [ready, game.id],
  );

  return (
    <div className="flex flex-col gap-3 text-[13px]">
      {error && <p role="alert">{error}</p>}
      {!error && !answers && <ProcessStatus>{m.packs_history_loading()}</ProcessStatus>}
      {answers?.length === 0 && <p className="text-haze">{m.packs_history_no_answers()}</p>}
      {answers && groupAnswers(answers).map(({ round, questions }, index) => (
        <section key={index} className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 rounded-md bg-bar px-2.5 py-1.5">
            <h3 className="font-semibold">
              {questions.every((question) => question.final) ? m.packs_final() : m.common_round_number({ number: round + 1 })}
            </h3>
            {pointsByPlayer(questions).map(({ playerId, points }) => (
              <span key={playerId}>
                <PlayerName player={game.players.find((player) => player.id === playerId)} />{' '}
                <span className="font-mono text-xs">{signed(points)}</span>
              </span>
            ))}
          </div>
          <ol className="flex flex-col gap-1.5 px-2.5">
            {questions.map((question, index) => (
              <li key={index} className="grid grid-cols-2 gap-x-4">
                <span className="wrap-anywhere">
                  {question.theme}
                  {!question.final && <span className="font-mono text-xs text-haze"> {formatScore(question.price)}</span>}
                </span>
                <ul className="flex flex-col gap-0.5">
                  {question.answers.map((answer) => (
                    <li key={answer.playerId} className="wrap-anywhere">
                      <PlayerName player={game.players.find((player) => player.id === answer.playerId)} />{' '}
                      <span className="sr-only">{answer.correct ? m.game_correct_sr() : m.game_wrong_sr()}</span>{' '}
                      <span aria-hidden className="text-haze">{answer.correct ? '✓' : '✗'}</span>{' '}
                      <span className="font-mono text-xs">{signed(answer.delta)}</span>
                      {answer.text && <span className="text-haze"> «{answer.text}»</span>}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
