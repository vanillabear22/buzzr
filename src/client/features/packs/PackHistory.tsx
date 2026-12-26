import { ChevronRight, Star, Trash2, Trophy } from 'lucide-react';
import { m } from '@/i18n';
import { useState } from 'react';
import type { GameSummary } from '../../../shared/game/index.ts';
import { formatDate, formatRating, formatRelative, formatScore, groupByDay, packStatsLine } from '@/lib/format';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import { useCallEffect } from '@/lib/hooks/use-call-effect';
import { describeError } from '@/lib/ack';
import { sortStandings } from '@/lib/ranking';
import { call } from '@/lib/socket';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/panel';
import { ProcessStatus } from '@/ui/process-status';
import { PlayerName } from '@/ui/player-dot';
import { Section } from '@/ui/section';
import { ConfirmDialog } from '@/ui/confirm-dialog';
import { cn } from '@/lib/utils';
import { GameLog } from './GameLog.tsx';

const PLAYED_DATE: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' };
const PLAYED_TIME: Intl.DateTimeFormatOptions = { timeStyle: 'short' };
/** Сколько последних пакетов видно в карточке лобби; все партии с удалением — в «Все». */
const RECENT = 3;

const rowButton = 'text-[13px] font-semibold text-haze';

/** Последняя партия каждого пакета, не больше `RECENT` пакетов (`games` — новые первыми). */
function recentPacks(games: readonly GameSummary[]): GameSummary[] {
  const recent: GameSummary[] = [];
  for (const game of games) {
    if (recent.length < RECENT && !recent.some((other) => other.packId === game.packId)) recent.push(game);
  }
  return recent;
}

const average = (ratings: readonly number[]) => ratings.reduce((sum, stars) => sum + stars, 0) / ratings.length;

function Rating({ ratings, withCount = false }: { ratings: readonly number[]; withCount?: boolean }) {
  if (!ratings.length) return null;
  const value = formatRating(average(ratings));
  return (
    <span role="img" aria-label={m.packs_history_rating({ average: value, count: ratings.length })} className="inline-flex shrink-0 items-center gap-1 text-xs text-haze">
      <Star aria-hidden className="size-3.5 fill-current text-primary" />
      {value}{withCount && ` (${ratings.length})`}
    </span>
  );
}

/** Места по счёту до финала: в финале часто ставят всё, и итоговый счёт мало говорит об игре. */
const standings = (game: GameSummary) =>
  sortStandings(game.players.map((player) => ({ ...player, score: player.scoreBeforeFinal, finalScore: player.score })));

/** Победители партии: все с наибольшим счётом до финала. */
function Winners({ game }: { game: GameSummary }) {
  const winners = standings(game).filter(({ rank }) => rank === 1).map(({ player }) => player);
  if (!winners.length) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-sm">
      <Trophy aria-label={m.packs_history_winner()} className="size-3.5 shrink-0 text-haze" />
      {winners.map((player, index) => (
        <span key={player.id} className="truncate">{index > 0 && ', '}<PlayerName player={player} /></span>
      ))}
    </span>
  );
}

/** Участники партии таблицей; колонка «Итог» — только если финал изменил чей-то счёт. */
function Standings({ game }: { game: GameSummary }) {
  const rows = standings(game);
  const withFinal = rows.some(({ player }) => player.finalScore !== player.score);
  const head = 'pb-0.5 pl-5 text-right text-xs font-normal text-haze';
  const cell = 'py-0.5 pl-5 text-right font-mono text-xs';
  return (
    <table className="w-full text-sm">
      <thead>
        <tr>
          <th scope="col" className="w-full"><span className="sr-only">{m.packs_history_player()}</span></th>
          <th scope="col" className={head}>{m.game_correct_sr()}</th>
          <th scope="col" className={head}>{m.game_wrong_sr()}</th>
          <th scope="col" className={cn(head, 'whitespace-nowrap')}>{withFinal ? m.packs_history_before_final() : m.packs_history_score()}</th>
          {withFinal && <th scope="col" className={head}>{m.packs_history_total()}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ player, rank }) => (
          <tr key={player.id}>
            <th scope="row" className="py-0.5 text-left font-normal">
              <span className="flex items-center gap-1.5">
                <span className="w-3.5 shrink-0">
                  {rank === 1 && <Trophy aria-label={m.packs_history_winner()} className="size-3.5 text-haze" />}
                </span>
                <PlayerName player={player} className="wrap-anywhere" />
              </span>
            </th>
            <td className={cn(cell, 'text-haze')}>{player.correct}</td>
            <td className={cn(cell, 'text-haze')}>{player.wrong}</td>
            <td className={cn(cell, 'text-[13px] font-semibold whitespace-nowrap')}>{formatScore(player.score)}</td>
            {withFinal && <td className={cn(cell, 'whitespace-nowrap text-haze')}>{formatScore(player.finalScore)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** История игр (HostLobbyHistory): последние пакеты в лобби, лента законченных партий с удалением — в панели «Все». */
export function PackHistory({ ready }: { ready: boolean }) {
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { run, busy, error: actionError } = useAsyncAction();
  const [refresh, setRefresh] = useState(0);
  const [allOpen, setAllOpen] = useState(false);
  /** Партия, открытая из ленты в своём окне. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [deletion, setDeletion] = useState<GameSummary | 'all' | null>(null);
  const openGame = games?.find((game) => game.id === openId);
  // «вчера» считается от момента загрузки списка, а не от каждой перерисовки
  const [now, setNow] = useState(() => Date.now());

  useCallEffect(
    () => (ready ? call('host:history', {}) : null),
    {
      onResult: ({ games }) => { setGames(games); setLoadError(null); setNow(Date.now()); },
      onError: (error) => setLoadError(describeError(error)),
    },
    [ready, refresh],
  );

  async function remove() {
    if (!deletion) return;
    if (deletion === 'all') await call('host:clearHistory', {});
    else await call('host:deleteHistoryGame', { id: deletion.id });
    setGames(list => deletion === 'all' ? [] : list?.filter(game => game.id !== deletion.id) ?? []);
  }

  return (
    <Section
      title={m.packs_history_title()}
      aside={games && games.length > 0 && (
        <Button type="button" variant="ghost" size="sm" className={rowButton} onClick={() => setAllOpen(true)}>
          {m.packs_history_all({ count: games.length })}
        </Button>
      )}
    >
      {loadError && (
        <div role="alert" className="flex items-center gap-3 text-sm">
          {loadError}
          <Button size="sm" variant="ghost" disabled={!ready || busy} onClick={() => { setLoadError(null); setRefresh(refresh + 1); }}>{m.packs_refresh()}</Button>
        </div>
      )}
      {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
      {!loadError && games === null && <ProcessStatus>{m.packs_history_loading()}</ProcessStatus>}
      {games?.length === 0 && <p className="text-sm text-haze">{m.packs_history_empty()}</p>}
      {games && games.length > 0 && (
        <ul className="flex flex-col gap-2">
          {recentPacks(games).map((game) => (
            <li key={game.id} className="flex items-center gap-3 rounded-lg bg-bar py-1 pr-1 pl-3">
              <span className="min-w-0 truncate font-medium">{game.packName}</span>
              <Winners game={game} />
              <span className="flex-1" />
              <Rating ratings={game.ratings} />
              <time dateTime={game.startedAt} title={formatDate(game.startedAt, PLAYED_DATE)} className="shrink-0 text-xs text-haze">
                {formatRelative(game.startedAt, now)}
              </time>
              <span className="text-xs text-haze">{packStatsLine(game)}</span>
            </li>
          ))}
        </ul>
      )}

      <Panel open={allOpen} onOpenChange={setAllOpen} title={m.packs_history_title()}
        footer={games && games.length > 0 && (
          <Button size="sm" variant="ghost" className={rowButton} disabled={!ready || busy} onClick={() => setDeletion('all')}>{m.packs_clear_all()}</Button>
        )}
      >
        <div className="flex flex-col gap-4">
          {groupByDay(games ?? [], now).map((day) => (
            <section key={day.label} className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-haze">{day.label}</h3>
              <ul className="flex flex-col gap-2">
                {day.items.map((game) => (
                  <li key={game.id} className="relative flex items-start gap-3 rounded-lg bg-bar px-3 py-2.5 hover:bg-accent">
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex items-baseline gap-2">
                        <time dateTime={game.startedAt} className="font-mono text-xs text-haze">{formatDate(game.startedAt, PLAYED_TIME)}</time>
                        <h4 className="min-w-0 font-medium wrap-anywhere">
                          {/* кнопка растянута на всю карточку */}
                          <button type="button" title={m.packs_history_open()} onClick={() => setOpenId(game.id)}
                            className="cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50">
                            {game.packName}
                            <ChevronRight aria-hidden className="ml-1 inline size-4 text-haze" />
                          </button>
                        </h4>
                        <Rating ratings={game.ratings} withCount />
                      </div>
                      <Standings game={game} />
                    </div>
                    <Button size="icon-sm" variant="ghost" className="relative text-haze" disabled={!ready || busy}
                      aria-label={m.packs_delete()} title={m.packs_delete()} onClick={() => setDeletion(game)}>
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Panel>

      <Panel open={openGame !== undefined} onOpenChange={(open) => { if (!open) setOpenId(null); }} title={openGame?.packName ?? ''}>
        {openGame && (
          <>
            <p className="flex flex-wrap items-center gap-x-3 text-xs text-haze">
              {formatDate(openGame.startedAt, PLAYED_DATE)}–{formatDate(openGame.finishedAt, PLAYED_TIME)} · {packStatsLine(openGame)}
              <Rating ratings={openGame.ratings} withCount />
            </p>
            <Standings game={openGame} />
            <GameLog key={openGame.id} game={openGame} ready={ready} />
          </>
        )}
      </Panel>

      <ConfirmDialog
        open={deletion !== null}
        onOpenChange={open => { if (!open) setDeletion(null); }}
        title={deletion === 'all' ? m.packs_clear_title() : m.packs_delete_title()}
        description={<>{deletion === 'all' ? m.packs_clear_body()
          : m.packs_delete_body({ name: deletion?.packName ?? '', date: deletion ? formatDate(deletion.startedAt, PLAYED_DATE) : '' })} {m.packs_delete_note()}</>}
        action={deletion === 'all' ? m.packs_clear_confirm() : m.packs_delete_confirm()}
        destructive
        onAction={() => void run(remove)}
      />
    </Section>
  );
}
