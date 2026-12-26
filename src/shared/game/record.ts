import { z } from 'zod';
import { AnswerRecord, ParticipantId, Stars, type State } from './state.ts';

/** Id партии в истории: безопасен для имени файла. */
export const GameId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

const GameRecordPlayer = z.object({
  id: ParticipantId,
  name: z.string(),
  enteredName: z.string(),
  color: z.int().nonnegative(),
  score: z.number(),
  correct: z.int().nonnegative(),
  wrong: z.int().nonnegative(),
});

/** Файл законченной партии в истории (packs, «История партий»). */
export const GameRecord = z.object({
  formatVersion: z.literal(1),
  id: GameId,
  packId: z.string(),
  packName: z.string(),
  rounds: z.int().nonnegative(),
  questions: z.int().nonnegative(),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  players: z.array(GameRecordPlayer),
  answers: z.array(AnswerRecord),
  ratings: z.array(Stars),
});
export type GameRecord = z.infer<typeof GameRecord>;

/** Партия в списке истории: без лога ответов; `correct` и `wrong` — без ответов финала. */
export const GameSummary = GameRecord.omit({ answers: true }).extend({
  players: z.array(GameRecordPlayer.extend({ scoreBeforeFinal: z.number() })),
});
export type GameSummary = z.infer<typeof GameSummary>;

/** Сводка для списка: вклад финала вычитается по логу, поэтому работает и для уже записанных партий. */
export function gameSummary({ answers, ...record }: GameRecord): GameSummary {
  return {
    ...record,
    players: record.players.map((player) => {
      const final = answers.filter((answer) => answer.final && answer.playerId === player.id);
      const correct = final.filter((answer) => answer.correct).length;
      return {
        ...player,
        scoreBeforeFinal: final.reduce((score, answer) => score - answer.delta, player.score),
        correct: Math.max(0, player.correct - correct),
        wrong: Math.max(0, player.wrong - (final.length - correct)),
      };
    }),
  };
}

/** Итоги законченной партии; `null`, пока игра не в итогах, после досрочного конца и в комнате старой версии. */
export function gameResult(state: State): GameRecord | null {
  const { game, phase, pack } = state;
  if (!game || !pack || phase.kind !== 'finished' || phase.early || game.finishedAt === undefined) return null;
  if (!GameId.safeParse(game.id).success) return null;
  return {
    formatVersion: 1,
    id: game.id,
    packId: pack.id,
    packName: pack.name,
    rounds: game.pack.rounds.length,
    questions: game.pack.rounds.reduce((sum, round) => sum + round.themes.reduce((n, theme) => n + theme.questions.length, 0), 0),
    startedAt: new Date(game.startedAt).toISOString(),
    finishedAt: new Date(game.finishedAt).toISOString(),
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      enteredName: player.enteredName ?? player.name,
      color: player.color,
      score: player.score,
      correct: game.stats[player.id]?.correct ?? 0,
      wrong: game.stats[player.id]?.wrong ?? 0,
    })),
    answers: game.answers,
    ratings: [...(game.hostRating === null ? [] : [game.hostRating]), ...Object.values(game.ratings)],
  };
}
