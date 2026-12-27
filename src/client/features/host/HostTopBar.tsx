import { Bot, Clock, House, Monitor, MoreHorizontal, Settings2, SkipForward, Square, UserRound } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useState } from 'react';
import type { HostView } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { questionTypeLabel, roundTitle } from '@/lib/format';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { ConfirmDialog } from '@/ui/confirm-dialog';
import { Button } from '@/ui/button';
import { Kbd } from '@/ui/kbd';
import { Link } from 'react-router';
import { BarDivider, TopBar, barPill } from '@/ui/app-bar';
import { formatClock } from '@/lib/clock';
import { useGameStore } from '@/lib/store';
import { HOTKEY_ARIA, HOTKEY_LABELS } from './hotkeys.ts';
import { SettingsForm } from './SettingsForm.tsx';

export interface HostTopBarGame {
  view: HostView;
  busy: boolean;
  run: (intent: HostIntent) => Promise<boolean>;
}

/** Шапка пульта (HostTopBar): в лобби — комната и «Открыть экран»; в игре — где мы, фаза, таймеры, отмена и меню. */
export function HostTopBar({ code, game }: { code: string | null; game?: HostTopBarGame }) {
  const screenHref = useScreenHref(code);
  return (
    <TopBar title={m.host_screen_title()}>
      {code && (
        <>
          <BarDivider />
          <p className="flex items-center gap-2">
            <span className="text-[13px] text-haze">{game ? m.common_room() : m.common_room_code()}</span>
            <span aria-label={m.host_lobby_room_code_aria({ code: code.split('').join(' ') })} className="font-mono text-sm font-semibold">
              {code}
            </span>
          </p>
          {game ? (
            <GameBar screenHref={screenHref} {...game} />
          ) : (
            <>
              <span className={barPill}>{m.common_lobby()}</span>
              <span className="flex-1" />
              <Button asChild variant="ghost" size="bar" className="text-haze">
                <Link to="/editor">{m.common_my_packs()}</Link>
              </Button>
              <Button asChild variant="secondary" size="bar">
                <a href={screenHref} title={screenHref} target="_blank" rel="noreferrer">{m.host_screen_open_screen()}</a>
              </Button>
            </>
          )}
        </>
      )}
    </TopBar>
  );
}

function phaseLabel(phase: HostView['phase']): string {
  switch (phase.kind) {
    case 'lobby':
      return m.common_lobby();
    case 'roundIntro':
      return m.common_round_themes();
    case 'board':
      return m.host_phase_board();
    case 'final':
      return {
        remove: m.host_phase_final_remove,
        stake: m.host_phase_final_stake,
        answer: m.host_phase_final_answer,
        judge: m.host_phase_final_judge,
        reveal: m.host_phase_final_reveal,
      }[phase.step.kind]();
    case 'finished':
      return m.common_results();
    case 'question':
      switch (phase.step.kind) {
        case 'reading':
          return m.host_phase_reading();
        case 'open':
          return m.host_phase_open();
        case 'answering':
          return m.host_phase_answering();
        case 'awaitReveal':
          return m.host_phase_await();
        case 'reveal':
          return m.common_reveal();
        case 'groupStake':
          return m.host_phase_group_stake({ type: questionTypeLabel('stakeAll') });
        case 'groupAnswer':
          return m.common_all_answer();
        case 'groupJudge':
          return m.host_phase_group_judge();
        case 'groupReveal':
          return m.host_phase_group_reveal({ type: questionTypeLabel('stakeAll') });
        case 'stake':
          return questionTypeLabel('stake');
        case 'secretGive':
          return m.host_status_secret_give({ type: questionTypeLabel('secret') });
        case 'secretPrice':
          return m.host_status_secret_price({ type: questionTypeLabel('secret') });
      }
  }
}

/**
 * Адрес — сетевой, как у ссылки входа: пульт открыт на localhost, а ссылку экрана набирают на ТВ.
 */
function useScreenHref(code: string | null): string {
  const addresses = useGameStore((s) => s.addresses);
  return code && addresses ? `${new URL(addresses.joinUrl).origin}/tv/${code}` : '/tv';
}

function GameBar({ screenHref, view, busy, run }: HostTopBarGame & { screenHref: string }) {
  const { phase } = view;
  const round = phase.kind === 'lobby' || phase.kind === 'finished' ? null : phase.round;
  const where = [view.pack?.name, round && roundTitle(round.name, round.index), phase.kind === 'final' && phase.themeName].filter(Boolean).join(' · ');
  const roundTimer = phase.kind === 'board' || phase.kind === 'question' ? view.roundTimer : null;
  const stepTimer = phase.kind === 'board' || phase.kind === 'question' || phase.kind === 'final' ? phase.timer : null;
  const [dialog, setDialog] = useState<'skip' | 'finish' | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const online = useGameStore((s) => s.connected && s.hostReady);

  return (
    <>
      <BarDivider />
      {where && <span className="min-w-0 truncate text-[13px] text-haze">{where}</span>}
      <span className={barPill}>{phaseLabel(phase)}</span>
      {roundTimer && <RoundClock timer={roundTimer} />}
      <span className="flex-1" />
      {stepTimer && <StepClock timer={stepTimer} />}
      <Button
        type="button"
        variant="ghost"
        disabled={!view.canUndo || busy}
        aria-keyshortcuts={HOTKEY_ARIA.undo}
        size="bar"
        className="text-haze"
        onClick={(event) => {
          event.currentTarget.blur();
          void run({ type: 'undo' });
        }}
      >
        {m.host_toolbar_undo()}
        <Kbd>{HOTKEY_LABELS.undo()}</Kbd>
      </Button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button type="button" variant="ghost" aria-label={m.host_top_menu()} className="size-[34px] rounded-lg p-0 data-[state=open]:bg-muted">
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={4}
            aria-label={m.host_top_menu()}
            className="z-50 flex w-[260px] flex-col gap-0.5 rounded-xl bg-stage p-1.5 text-sm text-paper shadow-lg"
          >
            <DropdownMenu.Item asChild className="flex h-10 cursor-pointer items-center gap-2.5 rounded-lg px-3 outline-none data-[highlighted]:bg-accent">
              <a href={screenHref} target="_blank" rel="noreferrer">
                <Monitor aria-hidden="true" className="size-4" />
                {m.host_top_screen()}
              </a>
            </DropdownMenu.Item>
            <DropdownMenu.Item asChild className="flex h-10 cursor-pointer items-center gap-2.5 rounded-lg px-3 outline-none data-[highlighted]:bg-accent">
              <Link to="/">
                <House aria-hidden="true" className="size-4" />
                {m.play_home_link()}
              </Link>
            </DropdownMenu.Item>
            {round && <>
              <DropdownMenu.Item onSelect={() => setSettingsOpen(true)} className="flex h-10 cursor-default items-center gap-2.5 rounded-lg px-3 outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent">
                <Settings2 aria-hidden="true" className="size-4" />
                {m.host_settings_open()}
              </DropdownMenu.Item>
              <DropdownMenu.Item
                disabled={busy}
                onSelect={() => void run({ type: 'setHostMode', mode: view.hostMode === 'auto' ? 'human' : 'auto' })}
                className="flex h-10 cursor-default items-center gap-2.5 rounded-lg px-3 outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent"
              >
                {view.hostMode === 'auto' ? <UserRound aria-hidden="true" className="size-4" /> : <Bot aria-hidden="true" className="size-4" />}
                {view.hostMode === 'auto' ? m.host_top_take_control() : m.host_top_give_control()}
              </DropdownMenu.Item>
              <DropdownMenu.Item
                disabled={busy}
                onSelect={() => setDialog('skip')}
                className="flex h-10 cursor-default items-center gap-2.5 rounded-lg px-3 outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent"
              >
                <SkipForward aria-hidden="true" className="size-4" />
                {m.host_top_skip()}
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="mx-1.5 my-1 h-px bg-muted" />
              <DropdownMenu.Item
                disabled={busy}
                onSelect={() => setDialog('finish')}
                className="flex h-10 cursor-default items-center gap-2.5 rounded-lg px-3 text-destructive outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent"
              >
                <Square aria-hidden="true" className="size-4" />
                {m.host_top_finish()}
              </DropdownMenu.Item>
            </>}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <SettingsForm hostMode={view.hostMode} settings={view.settings} disabled={!online} open={settingsOpen} onOpenChange={setSettingsOpen} />

      <ConfirmDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        title={dialog === 'skip' ? m.host_toolbar_skip_title() : m.host_toolbar_finish_title()}
        description={dialog === 'skip' && round ? m.host_toolbar_skip_description({ name: roundTitle(round.name, round.index) }) : m.host_toolbar_finish_description()}
        action={dialog === 'skip' ? m.host_toolbar_skip_round() : m.host_toolbar_finish_game()}
        destructive={dialog !== 'skip'}
        disabled={busy}
        onAction={() => void run({ type: dialog === 'skip' ? 'skipRound' : 'finishGame' })}
      />
    </>
  );
}

/** Таймер раунда: только показ, конец раунда обрабатывает сервер. */
function RoundClock({ timer }: { timer: NonNullable<HostView['roundTimer']> }) {
  const countdown = useCountdown(timer, 500);
  if (!countdown) return null;
  const up = countdown.remainingMs <= 0;
  return (
    <span title={m.host_top_round_timer()} className="inline-flex items-center gap-1.5 text-[13px] text-haze">
      <Clock aria-hidden="true" className="size-3.5" />
      <span role="timer" aria-label={m.host_round_timer_label()} className="font-mono">
        {up ? m.host_round_timer_up() : formatClock(countdown.remainingMs)}
      </span>
    </span>
  );
}

function StepClock({ timer }: { timer: NonNullable<HostView['roundTimer']> }) {
  const countdown = useCountdown(timer);
  if (!countdown) return null;
  return <span aria-hidden="true" className="font-mono text-[15px] font-semibold text-primary">{formatClock(countdown.remainingMs)}</span>;
}
