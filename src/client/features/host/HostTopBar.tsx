import { Clock, Monitor, MoreHorizontal, Settings2, SkipForward, Square } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useRef, useState } from 'react';
import type { HostView } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { roundTitle } from '@/lib/format';
import { useCountdown } from '@/lib/hooks/use-countdown';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog';
import { Button } from '@/ui/button';
import { Kbd } from '@/ui/kbd';
import { Link } from 'react-router';
import { Logo } from '@/ui/logo';
import { formatClock } from '@/lib/clock';
import { useGameStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { HOTKEY_ARIA, HOTKEY_LABELS } from './hotkeys.ts';
import { SettingsForm } from './SettingsForm.tsx';

export interface HostTopBarGame {
  view: HostView;
  busy: boolean;
  run: (intent: HostIntent) => Promise<boolean>;
}

const divider = <span aria-hidden="true" className="h-5 w-px shrink-0 bg-muted" />;
const pill = 'rounded-md bg-muted px-2 py-[3px] text-xs font-medium whitespace-nowrap text-haze';

/** Шапка пульта (HostTopBar): в лобби — комната и «Открыть экран»; в игре — где мы, фаза, таймеры, отмена и меню. */
export function HostTopBar({ code, game }: { code: string | null; game?: HostTopBarGame }) {
  const screenHref = useScreenHref(code);
  return (
    <header className="flex h-14 shrink-0 items-center gap-3.5 bg-bar px-5">
      <h1><Link to="/" title={m.play_home_link()}><Logo className="text-base" /></Link><span className="sr-only"> · {m.host_screen_title()}</span></h1>
      {code && (
        <>
          {divider}
          <p className="flex items-center gap-2">
            <span className="text-[13px] text-haze">{game ? m.host_top_room() : m.host_lobby_room_code()}</span>
            <span aria-label={m.host_lobby_room_code_aria({ code: code.split('').join(' ') })} className="font-mono text-sm font-semibold">
              {code}
            </span>
          </p>
          {game ? (
            <GameBar screenHref={screenHref} {...game} />
          ) : (
            <>
              <span className={pill}>{m.host_screen_lobby()}</span>
              <span className="flex-1" />
              <Button asChild variant="secondary" size="sm" className="h-[34px] rounded-lg text-[13px] font-semibold">
                <a href={screenHref} title={screenHref} target="_blank" rel="noreferrer">{m.host_screen_open_screen()}</a>
              </Button>
            </>
          )}
        </>
      )}
    </header>
  );
}

function phaseLabel(phase: HostView['phase']): string {
  switch (phase.kind) {
    case 'lobby':
      return m.host_screen_lobby();
    case 'roundIntro':
      return m.host_phase_round_intro();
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
      return m.host_phase_finished();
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
          return m.host_phase_reveal();
        case 'stake':
          return m.host_status_stake();
        case 'secretGive':
          return m.host_status_secret_give();
        case 'secretPrice':
          return m.host_status_secret_price();
      }
  }
}

/**
 * Экран открывается только с ключом, который сервер выдал пульту. Адрес — сетевой, как у ссылки входа:
 * пульт открыт на localhost, а ссылку экрана набирают на ТВ.
 */
function useScreenHref(code: string | null): string {
  const addresses = useGameStore((s) => s.addresses);
  return code && addresses ? `${new URL(addresses.joinUrl).origin}/screen/${code}?key=${addresses.screenKey}` : '/screen';
}

function GameBar({ screenHref, view, busy, run }: HostTopBarGame & { screenHref: string }) {
  const { phase } = view;
  const round = phase.kind === 'lobby' || phase.kind === 'finished' ? null : phase.round;
  const where = [view.pack?.name, round && roundTitle(round.name, round.index), phase.kind === 'final' && phase.themeName].filter(Boolean).join(' · ');
  const roundTimer = phase.kind === 'board' || phase.kind === 'question' ? view.roundTimer : null;
  const stepTimer = phase.kind === 'question' || phase.kind === 'final' ? phase.timer : null;
  const [dialog, setDialog] = useState<'skip' | 'finish' | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const online = useGameStore((s) => s.connected && s.hostReady);
  const actionRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      {divider}
      {where && <span className="min-w-0 truncate text-[13px] text-haze">{where}</span>}
      <span className={pill}>{phaseLabel(phase)}</span>
      {roundTimer && <RoundClock timer={roundTimer} />}
      <span className="flex-1" />
      {stepTimer && <StepClock timer={stepTimer} />}
      <Button
        type="button"
        variant="ghost"
        disabled={!view.canUndo || busy}
        aria-keyshortcuts={HOTKEY_ARIA.undo}
        className="h-[34px] rounded-lg px-3 text-[13px] font-semibold text-haze"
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
            {round && <>
              <DropdownMenu.Item onSelect={() => setSettingsOpen(true)} className="flex h-10 cursor-default items-center gap-2.5 rounded-lg px-3 outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent">
                <Settings2 aria-hidden="true" className="size-4" />
                {m.host_settings_open()}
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

      <SettingsForm settings={view.settings} disabled={!online} open={settingsOpen} onOpenChange={setSettingsOpen} />

      <AlertDialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <AlertDialogContent
          overlayClassName="bg-[rgb(10_8_20/0.62)]"
          // Enter в макете — подтверждение: фокус на действие, а не на «Отмену» (по умолчанию Radix)
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            actionRef.current?.focus();
          }}
          className="w-[460px] gap-3 rounded-2xl border-0 bg-stage p-6 sm:max-w-[460px]"
        >
          <AlertDialogHeader className="place-items-start gap-3 text-left">
            <AlertDialogTitle className="text-lg font-semibold">
              {dialog === 'skip' ? m.host_toolbar_skip_title() : m.host_toolbar_finish_title()}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-[1.55] text-haze">
              {dialog === 'skip' && round ? m.host_toolbar_skip_description({ name: roundTitle(round.name, round.index) }) : m.host_toolbar_finish_description()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-3 flex-row justify-end gap-2.5">
            <AlertDialogCancel variant="ghost" className="h-[34px] rounded-lg px-3 text-[13px] font-semibold text-haze">
              {m.host_dialog_cancel()}
              <Kbd>Esc</Kbd>
            </AlertDialogCancel>
            <AlertDialogAction
              ref={actionRef}
              variant={dialog === 'skip' ? 'default' : 'destructive'}
              disabled={busy}
              className={cn('h-11 rounded-lg px-4 text-[15px] font-semibold', dialog !== 'skip' && 'text-ink dark:bg-destructive dark:hover:bg-destructive/90')}
              onClick={() => void run({ type: dialog === 'skip' ? 'skipRound' : 'finishGame' })}
            >
              {dialog === 'skip' ? m.host_toolbar_skip_round() : m.host_toolbar_finish_game()}
              <Kbd>Enter</Kbd>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
