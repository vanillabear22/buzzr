import type { AnswerResultView, PlayerPublic } from '../../../shared/game/index.ts';
import { formatDelta } from '../../lib/format.ts';
import { m } from '../../i18n/index.ts';

export interface ScoreChange {
  player: PlayerPublic;
  correct: boolean;
  delta: number;
}

/** Подпись итога: «+300», «−300»; при нулевой дельте (вопрос без риска) — «неверно, без штрафа». */
export function formatChange({ correct, delta }: Pick<ScoreChange, 'correct' | 'delta'>): string {
  if (delta !== 0) return formatDelta(delta);
  return correct ? m.game_change_correct() : m.game_change_wrong_free();
}

/** Итоги ответов вопроса с данными игроков; итоги удалённых игроков пропускаются. */
export function scoreChanges(results: readonly AnswerResultView[], players: readonly PlayerPublic[]): ScoreChange[] {
  return results.flatMap((result) => {
    const player = players.find((p) => p.id === result.playerId);
    return player ? [{ player, correct: result.correct, delta: result.delta }] : [];
  });
}

/** Победители (все с первым местом) и остальные игроки в порядке мест. */
export function podium<T extends { rank: number }>(standings: readonly T[]): { winners: T[]; rest: T[] } {
  return { winners: standings.filter((s) => s.rank === 1), rest: standings.filter((s) => s.rank !== 1) };
}

/** Число колонок полосы счёта: до пяти игроков в один ряд, дальше два ряда. */
export function scoreboardColumns(count: number): number {
  return count <= 5 ? Math.max(1, count) : Math.ceil(count / 2);
}
