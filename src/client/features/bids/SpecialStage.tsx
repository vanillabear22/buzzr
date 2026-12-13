import { Lock } from 'lucide-react';
import type { PlayerPublic, ScreenPhaseView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { formatClock } from '@/lib/clock';
import { formatDelta, formatScore } from '@/lib/format';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { playerHex } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';

type Question = Extract<ScreenPhaseView, { kind: 'question' }>;

const center = 'flex min-h-0 flex-1 flex-col items-center justify-center gap-[22px] text-center';
const kicker = 'font-title text-sm font-medium tracking-[0.16em] text-haze uppercase lg:text-base';

function Name({ player }: { player: PlayerPublic | undefined }) {
  return <span style={player ? { color: playerHex(player.color) } : undefined}>{player?.name ?? m.game_player_fallback()}</span>;
}

/** Торги на общем экране (Screen-Auction, Screen-Auction-AllIn): очередь и текущая ставка. */
function AuctionStage({ phase, players }: { phase: Question; players: readonly PlayerPublic[] }) {
  const auction = phase.auction!;
  const countdown = useCountdown(phase.timer);
  const byId = (id: string | null | undefined) => players.find((p) => p.id === id);
  const bidder = byId(auction.bid?.playerId);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6">
      <ol aria-label={m.game_auction_order()} className="flex gap-3">
        {auction.order.map((id) => {
          const player = byId(id);
          if (!player) return null;
          const passed = auction.passed.includes(id);
          const current = id === auction.turnId;
          return (
            <li key={id} className={cn(
              'flex min-w-0 flex-1 flex-col items-center gap-2 rounded-[20px] p-4',
              passed ? 'bg-ink/45' : current ? 'bg-[#2F2950] shadow-[inset_0_0_0_3px_var(--color-primary)]' : 'bg-muted',
            )}>
              <PlayerAvatar name={player.name} color={player.color} off={passed} className="size-12 text-xl" />
              <span className={cn('max-w-full truncate text-xl', passed ? 'font-medium text-haze line-through' : 'font-semibold')}>{player.name}</span>
              {passed ? (
                <span className="text-sm text-haze">{m.game_pass().toLowerCase()}</span>
              ) : current && countdown ? (
                <span role="timer" aria-label={m.game_timer_aria()} className="font-mono text-base font-semibold text-primary">{formatClock(countdown.remainingMs)}</span>
              ) : (
                <span className="font-mono text-base text-haze">{formatScore(player.score ?? 0)}</span>
              )}
            </li>
          );
        })}
      </ol>
      <div role="status" className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
        {auction.bid && bidder ? (
          auction.bid.allIn ? (
            <>
              <span className="font-title text-[clamp(3.5rem,15vh,7rem)] leading-none font-bold tracking-[0.02em] uppercase" style={{ color: playerHex(bidder.color) }}>
                {m.game_all_in_title()}
              </span>
              <span className="font-title text-[32px] font-bold">
                {bidder.name} · <span className="font-mono">{formatScore(auction.bid.amount)}</span>
              </span>
            </>
          ) : (
            <>
              <span className="text-lg text-haze">{m.game_current_bid()}</span>
              <span className="font-title text-[clamp(3rem,11.5vh,5.25rem)] leading-none font-bold" style={{ color: playerHex(bidder.color) }}>
                {bidder.name} · <span className="font-mono">{formatScore(auction.bid.amount)}</span>
              </span>
            </>
          )
        ) : (
          <span className="font-title text-[40px] font-bold">{m.game_auction_starts({ name: byId(auction.turnId)?.name ?? '' })}</span>
        )}
      </div>
    </div>
  );
}

/**
 * Особый вопрос внутри карточки общего экрана: передача кота, выбор цены, торги, кот без вопроса.
 * `null` — обычный показ вопроса.
 */
export function SpecialStage({ phase, players }: { phase: Question; players: readonly PlayerPublic[] }) {
  const byId = (id: string | null | undefined) => players.find((p) => p.id === id);
  const step = phase.step.kind;

  if (step === 'stake' && phase.auction) return <AuctionStage phase={phase} players={players} />;

  if (step === 'secretGive') {
    const chooser = byId(phase.chooserId);
    return (
      <div role="status" className={center}>
        <span className={kicker}>{m.game_cat()}</span>
        <div className="flex items-center gap-5">
          {chooser && <PlayerAvatar name={chooser.name} color={chooser.color} className="size-[88px] text-[38px]" />}
          <span className="font-title text-[clamp(2.25rem,7.8vh,3.5rem)] font-bold">{m.game_cat_gives({ name: chooser?.name ?? '' })}</span>
        </div>
        {!phase.secret?.theme && (
          <p className="flex items-center gap-2.5 text-xl text-haze">
            <Lock aria-hidden="true" className="size-[18px]" />
            {m.game_cat_hidden()}
          </p>
        )}
      </div>
    );
  }

  if (step === 'secretPrice') {
    const receiver = byId(phase.secret?.targetId);
    const range = phase.secret?.range;
    return (
      <div role="status" className={center}>
        <span className={kicker}>{m.game_cat_theme()}</span>
        <p className="font-title text-[clamp(2.5rem,8.3vh,3.75rem)] leading-[1.05] font-bold wrap-anywhere">{phase.secret?.theme ?? phase.themeName}</p>
        {range && range.min !== range.max && (
          <p className="text-[26px] text-haze">
            {m.game_cat_price_from()} <span className="font-mono text-paper">{formatScore(range.min)}</span> {m.game_cat_price_to()}{' '}
            <span className="font-mono text-paper">{formatScore(range.max)}</span>
          </p>
        )}
        <div className="mt-2 flex items-center gap-3.5">
          {receiver && <PlayerAvatar name={receiver.name} color={receiver.color} className="size-12 text-xl" />}
          <span className="text-[26px] font-semibold">
            <Name player={receiver} /> {m.game_cat_chooses_price()}
          </span>
        </div>
      </div>
    );
  }

  if (phase.questionType === 'secretNoQuestion' && phase.solo) {
    const winner = byId(phase.solo.playerId);
    return (
      <div role="status" className={center}>
        <div className="flex items-center gap-6">
          {winner && <PlayerAvatar name={winner.name} color={winner.color} className="size-28 text-5xl" />}
          <span className="font-title text-[clamp(3.5rem,12vh,5.5rem)] leading-none font-bold">
            {winner?.name}{' '}
            <span className="font-mono" style={winner ? { color: playerHex(winner.color) } : undefined}>{formatDelta(phase.solo.win)}</span>
          </span>
        </div>
      </div>
    );
  }

  return null;
}
