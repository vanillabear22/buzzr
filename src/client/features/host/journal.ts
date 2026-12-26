import type { HostPhaseView, PlayerPublic } from '../../../shared/game/index.ts';
import { formatDelta, formatLag } from '../../lib/format.ts';
import { m } from '../../i18n/index.ts';

type QuestionPhase = Extract<HostPhaseView, { kind: 'question' }>;

/** Кусок строки журнала: точка цвета игрока или текст. */
export type JournalSegment = { dot: number } | { text: string };

/**
 * События текущего вопроса по порядку, собранные из view: выбор, открытие кнопок, вердикты, нажатия, итог.
 * shortcut: времени у событий нет, а нажатия сервер отдаёт только на шагах open/answering — после вердикта они
 * из журнала пропадают; если нужен полный журнал со временем, его должен вести reducer.
 */
export function questionJournal(phase: QuestionPhase, players: readonly PlayerPublic[]): JournalSegment[][] {
  const byId = new Map(players.map((player) => [player.id, player]));
  const who = (id: string | null): JournalSegment[] => {
    const player = id === null ? undefined : byId.get(id);
    return player ? [{ dot: player.color }, { text: ` ${player.name}` }] : [{ text: m.common_player_fallback() }];
  };
  const rows: JournalSegment[][] = [];
  const cell = { theme: phase.themeName, price: phase.price };

  rows.push(phase.chooserId ? [...who(phase.chooserId), { text: m.host_journal_pick(cell) }] : [{ text: m.host_journal_question(cell) }]);

  const step = phase.step.kind;
  const opened = !phase.group &&
    (step === 'open' || step === 'answering' || phase.step.reason === 'noBuzz' || (phase.solo === null && phase.results.length > 0));
  if (opened) rows.push([{ text: m.host_journal_opened() }]);

  for (const result of phase.results) {
    const verdict = result.correct ? m.common_correct().toLowerCase() : m.common_wrong().toLowerCase();
    const delta = result.delta === 0 ? '' : `, ${formatDelta(result.delta)}`;
    rows.push([...who(result.playerId), { text: ` — ${verdict}${delta}` }]);
  }

  const [first, ...late] = phase.buzzes;
  if (first) rows.push([...who(first.playerId), { text: m.host_journal_first() }]);
  if (late.length > 0) {
    rows.push(late.flatMap((buzz, index) => [
      ...(index > 0 ? [{ text: ' · ' }] : []),
      ...who(buzz.playerId),
      { text: ` ${formatLag(buzz.lagMs)}` },
    ]));
  }

  if (phase.step.reason === 'noBuzz') rows.push([{ text: m.host_journal_no_buzz() }]);
  if (step === 'reveal') rows.push([{ text: m.host_journal_revealed() }]);
  return rows;
}
