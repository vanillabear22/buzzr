import { useEffect, useRef, useState } from 'react';
import type { HostView, PlayerPublic } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { formatClock } from '@/lib/clock';
import { formatScore } from '@/lib/format';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { playerHex } from '@/lib/player-colors';
import { priceOptions } from '@/lib/price-options';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Kbd } from '@/ui/kbd';
import { PlayerAvatar } from '@/ui/player-avatar';
import { classifyTarget, HOTKEY_ARIA, HOTKEY_LABELS } from './hotkeys.ts';
import { questionTypeLabel } from './format.ts';
import type { QuestionPhase } from './QuestionCard.tsx';

type Run = (intent: HostIntent) => Promise<boolean>;

interface HostSpecialProps {
  view: HostView;
  phase: QuestionPhase;
  busy: boolean;
  run: Run;
}

const pill = 'rounded-md bg-muted px-2 py-[3px] text-xs font-medium whitespace-nowrap text-haze';
const tile = 'rounded-[10px] bg-ink/45';

/** Пробел вне полей ввода — главное действие панели (как на остальных шагах). */
function useSpace(action: (() => void) | null) {
  const latest = useRef(action);
  useEffect(() => {
    latest.current = action;
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? classifyTarget(event.target) : 'free';
      if (target !== 'free' || !latest.current) return;
      event.preventDefault();
      latest.current();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

function MainButton({ busy, onClick, children }: { busy: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" disabled={busy} aria-keyshortcuts={HOTKEY_ARIA.next} className="h-11 rounded-lg px-4 text-[15px] font-semibold"
      onClick={(event) => {
        event.currentTarget.blur();
        onClick();
      }}>
      {children}
      <Kbd>{HOTKEY_LABELS.next()}</Kbd>
    </Button>
  );
}

function Bar({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={m.host_action_group()} className="flex shrink-0 flex-wrap items-center gap-3 rounded-xl bg-stage px-6 py-5">
      <div role="status" className="flex min-w-0 flex-col gap-1">
        <span className="text-[17px] font-semibold">{title}</span>
        {hint && <span className="text-[13px] text-haze">{hint}</span>}
      </div>
      <span className="flex-1" />
      {children}
    </div>
  );
}

/** Выбор из ряда (получатель, цена): `aria-pressed` у выбранного. */
function Choice({ pressed, disabled, onClick, children }: { pressed: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={pressed} disabled={disabled} onClick={onClick}
      className={cn(
        'inline-flex h-[52px] min-w-0 flex-1 items-center justify-center gap-2 rounded-[10px] text-[15px] font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        tile,
        pressed && 'bg-[#2F2950] shadow-[inset_0_0_0_2px_var(--color-primary)]',
        disabled && 'text-haze',
      )}>
      {children}
    </button>
  );
}

function priceText(range: { min: number; max: number; step: number }): string {
  if (range.min === range.max) return formatScore(range.min);
  const span = `${formatScore(range.min)}–${formatScore(range.max)}`;
  return range.step > 0 && range.step < range.max - range.min ? m.host_special_price_step({ span, step: formatScore(range.step) }) : span;
}

/** Кот в мешке на пульте (Sp-Host-Cat-Give, Sp-Host-Cat-Price): ведущий может выбрать за игрока. */
function CatPanel({ view, phase, busy, run }: HostSpecialProps) {
  const byId = (id: string | null | undefined) => view.players.find((p) => p.id === id);
  const giving = phase.step.kind === 'secretGive';
  const controls = phase.controls;
  const targets = controls.kind === 'giveSecret' ? controls.targets : [];
  const range = controls.kind === 'choosePrice' ? controls.range : phase.secret?.range ?? null;
  const prices = controls.kind === 'choosePrice' ? priceOptions(controls.range) : null;
  const [target, setTarget] = useState<string | null>(targets.length === 1 ? targets[0]! : null);
  const [price, setPrice] = useState<number | null>(prices?.length === 1 ? prices[0]! : null);
  const [typedPrice, setPriceText] = useState('');
  const chooser = byId(phase.chooserId);
  const receiver = byId(phase.secret?.targetId);
  const typed = Number(typedPrice);
  const chosenPrice = prices ? price : typedPrice && Number.isInteger(typed) ? typed : null;
  const cell = phase.board.themes[phase.themeIndex];
  const cellPrice = cell?.cells.find((c) => c.questionIndex === phase.questionIndex)?.price ?? phase.price;

  const submit = giving
    ? target !== null ? () => void run({ type: 'giveSecret', targetId: target }) : null
    : chosenPrice !== null ? () => void run({ type: 'choosePrice', price: chosenPrice }) : null;
  useSpace(busy || !submit ? null : submit);

  const title = giving
    ? m.host_special_give_title({ name: chooser?.name ?? m.common_player_fallback() })
    : m.host_special_price_title({ name: receiver?.name ?? m.common_player_fallback() });

  return (
    <>
      <section className="flex shrink-0 flex-col gap-4 rounded-xl bg-stage p-6">
        <header className="flex flex-wrap items-center gap-2.5">
          <span className={pill}>{m.host_special_cat()}</span>
          <h2 className="text-[17px] font-semibold">{title}</h2>
        </header>
        <dl className="flex gap-2.5">
          {[
            [m.host_special_cell(), `${cell?.name ?? ''} · ${formatScore(cellPrice)}`],
            [m.host_special_cat_theme(), phase.secret?.theme ?? phase.themeName],
            [m.host_special_price(), range ? priceText(range) : '—'],
            [m.host_special_type(), questionTypeLabel(phase.type)],
          ].map(([label, value]) => (
            <div key={label} className={cn('flex min-w-0 flex-1 flex-col gap-1 px-4 py-3', tile)}>
              <dt className="text-xs text-haze">{label}</dt>
              <dd className="text-base font-semibold wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
        {giving ? (
          <div className="flex flex-wrap gap-2">
            {view.players.map((player) => {
              const allowed = targets.includes(player.id);
              return (
                <Choice key={player.id} pressed={target === player.id} disabled={busy || !allowed} onClick={() => setTarget(player.id)}>
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: playerHex(player.color) }} />
                  {player.name}
                  {!allowed && player.id === phase.chooserId && <span className="text-xs text-haze">{m.host_special_not_self()}</span>}
                </Choice>
              );
            })}
          </div>
        ) : prices ? (
          <div className="flex flex-wrap gap-2">
            {prices.map((value) => (
              <Choice key={value} pressed={price === value} disabled={busy} onClick={() => setPrice(value)}>
                <span className="font-mono">{formatScore(value)}</span>
              </Choice>
            ))}
          </div>
        ) : null}
      </section>
      <span className="flex-1" />
      <Bar
        title={giving
          ? target ? m.host_special_receiver({ name: byId(target)?.name ?? '' }) : m.host_special_pick_receiver()
          : chosenPrice !== null ? m.host_special_price_value({ price: formatScore(chosenPrice) }) : m.host_special_pick_price()}
        hint={giving ? m.host_special_give_hint() : m.host_special_price_hint({ name: receiver?.name ?? m.common_player_fallback() })}
      >
        {!giving && !prices && range && (
          <input aria-label={m.host_special_price()} type="number" inputMode="numeric" min={range.min} max={range.max}
            value={typedPrice} onChange={(event) => setPriceText(event.target.value)}
            className="h-11 w-[110px] rounded-lg bg-muted text-center font-mono text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
        )}
        {submit && (
          <MainButton busy={busy} onClick={submit}>
            {giving ? m.host_special_give_action() : m.host_special_price_action({ price: formatScore(chosenPrice ?? 0) })}
          </MainButton>
        )}
      </Bar>
    </>
  );
}

/** Аукцион на пульте (Sp-Host-Auction): очередь, текущая ставка, ход за игрока. */
function AuctionPanel({ view, phase, busy, run }: HostSpecialProps) {
  const auction = phase.auction!;
  const controls = phase.controls.kind === 'stake' ? phase.controls : null;
  const countdown = useCountdown(phase.timer);
  const byId = (id: string | null | undefined): PlayerPublic | undefined => view.players.find((p) => p.id === id);
  const turn = byId(auction.turnId);
  const bidder = byId(auction.bid?.playerId);
  const canRaise = controls !== null && controls.minRaise <= controls.max;
  const [text, setText] = useState(String(controls?.minRaise ?? ''));
  const amount = Number(text);
  const validRaise = canRaise && Number.isInteger(amount) && amount >= controls.minRaise && amount <= controls.max;
  const raise = validRaise ? () => void run({ type: 'stake', bid: { kind: 'raise', amount } }) : null;
  useSpace(busy ? null : raise);

  return (
    <>
      <section className="flex shrink-0 flex-col gap-[18px] rounded-xl bg-stage p-6">
        <header className="flex flex-wrap items-center gap-2.5">
          <span className={pill}>{m.host_type_stake()}</span>
          <span className={pill}>{phase.themeName}</span>
          <span className="text-[15px] text-haze">
            {m.host_special_nominal()} <span className="font-mono text-paper">{formatScore(phase.price)}</span>
          </span>
        </header>
        <ol aria-label={m.host_special_order()} className="flex gap-2">
          {auction.order.map((id) => {
            const player = byId(id);
            if (!player) return null;
            const passed = auction.passed.includes(id);
            const current = id === auction.turnId;
            return (
              <li key={id} className={cn('flex min-w-0 flex-1 items-center gap-2 p-3', tile, current && 'bg-[#2F2950] shadow-[inset_0_0_0_2px_var(--color-primary)]', passed && 'text-haze')}>
                <PlayerAvatar name={player.name} color={player.color} off={passed} className="size-[26px] text-[11px]" />
                <span className={cn('min-w-0 truncate', passed ? 'line-through' : current ? 'font-semibold' : 'font-medium')}>{player.name}</span>
                <span className="flex-1" />
                {passed ? (
                  <span className="text-xs">{m.game_pass().toLowerCase()}</span>
                ) : current && countdown ? (
                  <span role="timer" aria-label={m.host_timer_stake()} className="font-mono text-[13px] text-primary">{formatClock(countdown.remainingMs)}</span>
                ) : id === auction.bid?.playerId ? (
                  <span className="font-mono text-[13px]">{formatScore(auction.bid.amount)}</span>
                ) : null}
              </li>
            );
          })}
        </ol>
        <div role="status" className={cn('flex items-center gap-3.5 px-5 py-4', tile)}>
          <span className="text-[13px] text-haze">{m.host_special_current_bid()}</span>
          {bidder && auction.bid ? (
            <>
              <PlayerAvatar name={bidder.name} color={bidder.color} className="size-8 text-[13px]" />
              <span className="font-title text-[26px] font-bold">
                {bidder.name} · <span className="font-mono">{formatScore(auction.bid.amount)}</span>
                {auction.bid.allIn && <span className="ml-3 text-base text-haze">{m.game_all_in()}</span>}
              </span>
            </>
          ) : (
            <span className="text-[17px] font-semibold">{m.host_special_no_bid()}</span>
          )}
        </div>
      </section>
      <span className="flex-1" />
      <Bar
        title={m.host_special_turn({ name: turn?.name ?? m.common_player_fallback() })}
        hint={canRaise ? m.host_special_raise_range({ min: formatScore(controls.minRaise), max: formatScore(controls.max) }) : undefined}
      >
        {controls && (
          <>
            {canRaise && (
              <input aria-label={m.host_special_bid_for({ name: turn?.name ?? '' })} type="number" inputMode="numeric"
                min={controls.minRaise} max={controls.max} value={text} onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && raise) raise();
                }}
                className="h-11 w-[110px] rounded-lg bg-muted text-center font-mono text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
            )}
            {controls.canPass && (
              <Button type="button" variant="ghost" disabled={busy} className="h-[34px] rounded-lg px-3 text-[13px] font-semibold text-haze"
                onClick={() => void run({ type: 'stake', bid: { kind: 'pass' } })}>
                {m.game_pass()}
              </Button>
            )}
            {controls.canAllIn && (
              <Button type="button" variant="secondary" disabled={busy} className="h-11 rounded-lg px-4 text-[15px] font-semibold"
                onClick={() => void run({ type: 'stake', bid: { kind: 'allIn' } })}>
                {m.game_all_in()} · <span className="font-mono">{formatScore(turn?.score ?? 0)}</span>
              </Button>
            )}
            {canRaise && <MainButton busy={busy || !raise} onClick={() => raise?.()}>{m.game_stake_place()}</MainButton>}
          </>
        )}
      </Bar>
    </>
  );
}

/** Особые шаги вопроса на пульте: передача кота, выбор цены, торги. Заменяет карточку вопроса и панель шага. */
export function HostSpecial(props: HostSpecialProps) {
  const key = `${props.phase.themeIndex}:${props.phase.questionIndex}:${props.phase.step.kind}`;
  if (props.phase.step.kind === 'stake' && props.phase.auction) {
    // ключ по минимальной ставке: после чужого хода поле заново заполняется новым минимумом
    const minRaise = props.phase.controls.kind === 'stake' ? props.phase.controls.minRaise : 0;
    return <AuctionPanel key={`${key}:${props.phase.auction.turnId}:${minRaise}`} {...props} />;
  }
  return <CatPanel key={key} {...props} />;
}
