import { Lock } from 'lucide-react';
import type { PlayerPublic, ScreenPhaseView } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { formatClock } from '@/lib/clock';
import { formatDelta, formatScore, questionTypeLabel } from '@/lib/format';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { playerHex } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { FitBox } from '@/ui/fit-box';
import { PlayerAvatar } from '@/ui/player-avatar';

type Question = Extract<ScreenPhaseView, { kind: 'question' }>;

const center = 'flex-1 items-center gap-[0.35em] text-center';
const kicker = 'font-title note-30 font-medium tracking-[0.16em] text-haze uppercase';
const note = 'note-40';

function Name({ player }: { player: PlayerPublic | undefined }) {
  return <span style={player ? { color: playerHex(player.color) } : undefined}>{player?.name ?? m.common_role_player()}</span>;
}

/** Цена кота: одна или диапазон «от … до …». */
export function CatPrice({ range: { min, max }, className }: { range: { min: number; max: number }; className?: string }) {
  return (
    <p className={className}>
      {min === max ? m.common_price() : m.game_cat_price_from()} <span className="font-mono">{formatScore(min)}</span>
      {min !== max && <> {m.game_cat_price_to()} <span className="font-mono">{formatScore(max)}</span></>}
    </p>
  );
}

/** Торги на общем экране (Screen-Auction, Screen-Auction-AllIn): очередь и текущая ставка. */
function AuctionStage({ phase, players }: { phase: Question; players: readonly PlayerPublic[] }) {
  const auction = phase.auction!;
  const countdown = useCountdown(phase.timer);
  const byId = (id: string | null | undefined) => players.find((p) => p.id === id);
  const bidder = byId(auction.bid?.playerId);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6">
      <ol aria-label={m.common_auction_order()} className="flex gap-3">
        {auction.order.map((id) => {
          const player = byId(id);
          if (!player) return null;
          const passed = auction.passed.includes(id);
          const current = id === auction.turnId;
          return (
            <li key={id} className={cn(
              'flex min-w-0 flex-1 flex-col items-center gap-2 rounded-[calc(var(--u)*20)] p-4',
              passed ? 'bg-ink/45' : current ? 'bg-[#2F2950] shadow-[inset_0_0_0_3px_var(--color-primary)]' : 'bg-muted',
            )}>
              <PlayerAvatar name={player.name} color={player.color} off={passed} className="size-14 text-[length:calc(var(--u)*24)]" />
              <div className={cn('flex h-14 w-full text-center leading-[1.1]', passed ? 'font-medium text-haze line-through' : 'font-semibold')}>
                <FitBox maxHeight={0.5} maxWidth={0.2} className="flex-1">{player.name}</FitBox>
              </div>
              {passed ? (
                <span className="text-[length:calc(var(--u)*20)] text-haze">{m.game_pass().toLowerCase()}</span>
              ) : current && countdown ? (
                <span role="timer" aria-label={m.game_timer_aria()} className="font-mono text-[length:calc(var(--u)*22)] font-semibold text-primary">{formatClock(countdown.remainingMs)}</span>
              ) : (
                <span className="font-mono text-[length:calc(var(--u)*22)] text-haze">{player.score === null ? '\u00a0' : formatScore(player.score)}</span>
              )}
            </li>
          );
        })}
      </ol>
      <div role="status" className="flex min-h-0 flex-1">
        <FitBox maxHeight={0.24} maxWidth={0.08} className={center}>
          {auction.bid && bidder ? (
            auction.bid.allIn ? (
              <>
                <span className="font-title leading-none font-bold tracking-[0.02em] uppercase" style={{ color: playerHex(bidder.color) }}>
                  {m.common_all_in()}
                </span>
                <span className={cn(note, 'font-title font-bold')}>
                  {bidder.name} · <span className="font-mono">{formatScore(auction.bid.amount)}</span>
                </span>
              </>
            ) : (
              <>
                <span className={cn(note, 'text-haze')}>{m.common_current_bid()}</span>
                <span className="font-title leading-none font-bold" style={{ color: playerHex(bidder.color) }}>
                  {bidder.name} · <span className="font-mono">{formatScore(auction.bid.amount)}</span>
                </span>
              </>
            )
          ) : (
            <span className="font-title leading-[1.1] font-bold text-balance">{m.game_auction_starts({ name: byId(auction.turnId)?.name ?? '' })}</span>
          )}
        </FitBox>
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
      <div role="status" className="flex min-h-0 flex-1">
        <FitBox maxHeight={0.18} maxWidth={0.07} className={center}>
          <span className={kicker}>{questionTypeLabel(phase.questionType)}</span>
          <div className="flex flex-col items-center gap-[0.25em]">
            {chooser && <PlayerAvatar name={chooser.name} color={chooser.color} className="size-[2em] text-[0.6em]" />}
            <span className="font-title leading-[1.1] font-bold text-balance">{m.game_cat_gives({ name: chooser?.name ?? '' })}</span>
          </div>
          {phase.secret?.range && <CatPrice range={phase.secret.range} className={cn(note, 'text-haze [&>span]:text-paper')} />}
          {!phase.secret?.theme && (
            <p className={cn(note, 'flex items-center gap-[0.5em] text-haze')}>
              <Lock aria-hidden="true" className="size-[1em]" />
              {m.game_cat_hidden()}
            </p>
          )}
        </FitBox>
      </div>
    );
  }

  if (step === 'secretPrice') {
    const receiver = byId(phase.secret?.targetId);
    const range = phase.secret?.range;
    return (
      <div role="status" className="flex min-h-0 flex-1">
        <FitBox maxHeight={0.18} maxWidth={0.07} className={center}>
          <span className={kicker}>{m.common_cat_theme()}</span>
          <p className="font-title leading-[1.05] font-bold text-balance">{phase.secret?.theme ?? phase.themeName}</p>
          {range && <CatPrice range={range} className={cn(note, 'text-haze [&>span]:text-paper')} />}
          <div className={cn(note, 'flex items-center gap-[0.5em]')}>
            {receiver && <PlayerAvatar name={receiver.name} color={receiver.color} className="size-[3em] text-[0.6em]" />}
            <span className="font-semibold">
              <Name player={receiver} /> {m.game_cat_chooses_price()}
            </span>
          </div>
        </FitBox>
      </div>
    );
  }

  if (phase.questionType === 'secretNoQuestion' && phase.solo) {
    const winner = byId(phase.solo.playerId);
    return (
      <div role="status" className="flex min-h-0 flex-1">
        <FitBox maxHeight={0.18} maxWidth={0.07} className={center}>
          <div className="flex flex-col items-center gap-[0.25em]">
            {winner && <PlayerAvatar name={winner.name} color={winner.color} className="size-[2em] text-[0.6em]" />}
            <span className="font-title leading-none font-bold">
              {winner?.name}{' '}
              <span className="font-mono" style={winner ? { color: playerHex(winner.color) } : undefined}>{formatDelta(phase.solo.win)}</span>
            </span>
          </div>
        </FitBox>
      </div>
    );
  }

  return null;
}
