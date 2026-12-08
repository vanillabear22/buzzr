import type { AnswerResultView, PlayerPublic } from '../../../shared/game/index.ts';

/** 1500 → «1 500», -200 → «−200» (неразрывные пробелы). */
export function formatScore(score: number): string {
  const digits = Math.abs(Math.trunc(score)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return score < 0 ? `−${digits}` : digits;
}

/** Изменение счёта со знаком: 300 → «+300», -300 → «−300». */
export function formatDelta(delta: number): string {
  return delta < 0 ? formatScore(delta) : `+${formatScore(delta)}`;
}

export interface ScoreChange {
  player: PlayerPublic;
  correct: boolean;
  delta: number;
}

/** Подпись итога: «+300», «−300»; при нулевой дельте (вопрос без риска) — «неверно, без штрафа». */
export function formatChange({ correct, delta }: Pick<ScoreChange, 'correct' | 'delta'>): string {
  if (delta !== 0) return formatDelta(delta);
  return correct ? 'верно' : 'неверно, без штрафа';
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
