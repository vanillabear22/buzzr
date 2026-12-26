import { Clock, Users } from 'lucide-react';
import type { HostView, PlayerPublic } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { formatDelta } from '@/lib/format';
import { playerBg, playerHex } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Kbd } from '@/ui/kbd';
import { PlayerAvatar } from '@/ui/player-avatar';
import { HOTKEY_ARIA, HOTKEY_LABELS, hasFrameKey } from './hotkeys.ts';
import { StepTimer } from './StepTimer.tsx';

type Run = (intent: HostIntent) => Promise<boolean>;

interface IntentButtonProps {
  intent: HostIntent;
  run: Run;
  busy: boolean;
  /** Без клавиши — когда пробел на этом шаге занят главным действием. */
  hotkey?: keyof typeof HOTKEY_LABELS;
  /** main — главное действие шага, quiet — второстепенное, wrong — «Неверно». */
  look?: 'main' | 'quiet' | 'wrong';
  children: React.ReactNode;
}

/**
 * Кнопка с подсказкой клавиши. После клика фокус снимается: иначе следующий пробел «нажал бы»
 * эту же кнопку ещё раз, а не действие шага.
 */
function IntentButton({ intent, run, busy, hotkey, look = 'main', children }: IntentButtonProps) {
  return (
    <Button
      type="button"
      variant={look === 'main' ? 'default' : look === 'wrong' ? 'secondary' : 'ghost'}
      size={look === 'quiet' ? 'bar' : 'main'}
      disabled={busy}
      aria-keyshortcuts={hotkey && HOTKEY_ARIA[hotkey]}
      className={cn(look === 'quiet' && 'text-haze', look === 'wrong' && 'text-destructive')}
      onClick={(event) => {
        event.currentTarget.blur();
        void run(intent);
      }}
    >
      {children}
      {hotkey && <Kbd>{HOTKEY_LABELS[hotkey]()}</Kbd>}
    </Button>
  );
}

function Status({ title }: { title: React.ReactNode }) {
  return (
    <p
      role="status"
      title={typeof title === 'string' ? title : undefined}
      className="min-w-36 truncate text-[17px] leading-5 font-semibold"
    >
      {title}
    </p>
  );
}

function IconBadge({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-haze [&_svg]:size-[22px]">{children}</span>;
}

const signed = (delta: number) => <span className="font-mono">{formatDelta(delta)}</span>;

interface ActionBarProps {
  view: HostView;
  busy: boolean;
  run: Run;
  /** Что сейчас играет на общем экране (макет Host-Game-Media). */
  playing?: 'audio' | 'video' | undefined;
}

/** Панель шага под карточкой (макет Host-Game-*): что сейчас происходит и главное действие. */
export function ActionBar({ view, busy, run, playing }: ActionBarProps) {
  const { phase, players } = view;
  const shared = { run, busy };
  const byId = (id: string | null | undefined): PlayerPublic | undefined => players.find((player) => player.id === id);
  let content: React.ReactNode = null;

  if (phase.kind === 'roundIntro') {
    content = (
      <>
        <Status title={m.host_phase_round_intro()} />
        <span className="flex-1" />
        <IntentButton intent={{ type: 'next' }} hotkey="next" {...shared}>{m.host_action_start_round()}</IntentButton>
      </>
    );
  } else if (phase.kind === 'finished') {
    content = (
      <>
        <Status title={m.host_phase_finished()} />
        <span className="flex-1" />
        <IntentButton intent={{ type: 'playAgain' }} hotkey="playAgain" {...shared}>{m.host_action_play_again()}</IntentButton>
      </>
    );
  } else if (phase.kind === 'question') {
    const step = phase.step.kind;
    const reveal = (look: 'main' | 'quiet') => (
      <IntentButton intent={{ type: 'reveal' }} hotkey={look === 'main' ? 'reveal' : undefined} look={look} {...shared}>
        {m.host_action_reveal()}
      </IntentButton>
    );
    const { frames, content: items } = phase;
    const hasNextFrame = frames !== null && frames.end < items.length;
    const allFrames = frames !== null && frames.start === 0 && !hasNextFrame;
    // Пока есть непоказанные кадры, главное действие шага — следующий кадр.
    const stepLook = hasNextFrame ? 'quiet' : 'main';
    const frameButtons = (look: 'main' | 'quiet') => (
      <>
        {frames && !allFrames && <IntentButton intent={{ type: 'showFrames', all: true }} look="quiet" {...shared}>{m.host_action_all_frames()}</IntentButton>}
        {hasNextFrame && (
          <IntentButton intent={{ type: 'showFrames', all: false }} hotkey={hasFrameKey(step) ? 'nextFrame' : undefined} look={look} {...shared}>
            {m.host_action_next_frame()}
          </IntentButton>
        )}
      </>
    );
    if (step === 'reading') {
      const auto = view.settings.openButtons === 'auto';
      content = (
        <>
          <Status
            title={playing === 'video' ? m.host_panel_media_video_title()
              : playing === 'audio' ? m.host_panel_media_audio_title()
              : auto ? m.host_panel_auto_title() : m.host_panel_reading_title()}
          />
          <span className="flex-1" />
          {frameButtons('main')}
          <IntentButton intent={{ type: 'openButtons' }} hotkey={hasNextFrame ? undefined : 'openButtons'} look={stepLook} {...shared}>
            {phase.group ? m.host_action_start_answers() : auto ? m.host_action_open_now() : m.host_action_open_buttons()}
          </IntentButton>
        </>
      );
    } else if (step === 'groupReveal') {
      content = (
        <>
          <Status title={m.host_final_revealed_count({ done: phase.results.length, total: phase.entries.length })} />
          <span className="flex-1" />
          <IntentButton intent={{ type: 'next' }} hotkey="next" {...shared}>{m.host_final_reveal_next()}</IntentButton>
        </>
      );
    } else if (step === 'groupStake' || step === 'groupAnswer' || step === 'groupJudge') {
      const judging = step === 'groupJudge';
      const left = phase.entries.filter((entry) => (judging ? entry.verdict : step === 'groupStake' ? entry.stake : entry.answer) === null);
      const names = left.map((entry) => byId(entry.playerId)?.name ?? m.common_player_fallback()).join(', ');
      content = (
        <>
          <Status title={step === 'groupStake' ? m.host_final_wait_stakes({ names }) : !judging ? m.host_final_wait_answers({ names }) : left.length > 0 ? m.host_final_no_verdicts({ names }) : m.host_final_judged()} />
          {phase.timer && <div className="min-w-24"><StepTimer timer={phase.timer} label={m.host_final_timer()} /></div>}
          <span className="flex-1" />
          {frameButtons(judging ? 'quiet' : 'main')}
          {judging && (
            <IntentButton intent={{ type: 'next' }} hotkey="next" run={run} busy={busy || left.length > 0}>
              {phase.group?.staked ? m.host_final_reveal_next() : m.host_action_reveal_answers()}
            </IntentButton>
          )}
        </>
      );
    } else if (step === 'open') {
      content = (
        <>
          <Status title={m.host_phase_open()} />
          {phase.timer && <div className="min-w-24"><StepTimer timer={phase.timer} label={m.host_timer_buzz()} /></div>}
          <span className="flex-1" />
          {frameButtons('main')}
          {reveal(stepLook)}
        </>
      );
    } else if (step === 'answering') {
      const player = byId(phase.answeringId);
      content = (
        <>
          <div role="status" className={cn('flex h-11 min-w-40 items-center gap-2 rounded-[10px] px-3 text-ink', player ? playerBg(player.color) : 'bg-haze')}>
            <span className="shrink-0 text-xs font-medium">{m.host_panel_answering()}</span>
            <span title={player?.name} className="truncate font-title text-base font-bold">{player?.name ?? m.common_player_fallback()}</span>
          </div>
          {phase.solo && (
            <Status
              title={m.host_panel_solo_score({ win: formatDelta(phase.solo.win), lose: formatDelta(-phase.solo.lose) })}
            />
          )}
          {phase.timer && (
            <div className="min-w-24">
              <StepTimer timer={phase.timer} label={m.host_timer_answering()} color={player ? playerHex(player.color) : undefined} />
            </div>
          )}
          <span className="flex-1" />
          {frameButtons('quiet')}
          {reveal('quiet')}
          <IntentButton intent={{ type: 'judge', correct: true }} hotkey="correct" {...shared}>{m.host_action_correct()}</IntentButton>
          <IntentButton intent={{ type: 'judge', correct: false }} hotkey="wrong" look="wrong" {...shared}>{m.host_action_wrong()}</IntentButton>
        </>
      );
    } else if (step === 'awaitReveal') {
      const reason = phase.step.reason;
      const last = phase.results.at(-1);
      const player = byId(last?.playerId);
      const verdict = (reason === 'correct' || reason === 'wrong') && last;
      content = (
        <>
          {verdict && player ? (
            <PlayerAvatar name={player.name} color={player.color} className="size-11 text-lg" />
          ) : (
            <IconBadge>{reason === 'noBuzz' ? <Clock aria-hidden="true" /> : <Users aria-hidden="true" />}</IconBadge>
          )}
          <Status
            title={
              verdict ? (
                <>
                  {(reason === 'correct' ? m.host_panel_await_correct : m.host_panel_await_wrong)({ name: player?.name ?? m.common_player_fallback() })}{' '}
                  {last.delta !== 0 && signed(last.delta)}
                </>
              ) : reason === 'noBuzz' ? m.host_panel_await_no_buzz() : m.host_panel_await_all_wrong()
            }
          />
          <span className="flex-1" />
          {frameButtons('quiet')}
          {reveal('main')}
        </>
      );
    } else if (step === 'reveal') {
      content = (
        <>
          <Status title={m.host_panel_reveal_title()} />
          <span className="flex-1" />
          <IntentButton intent={{ type: 'next' }} hotkey="next" {...shared}>{m.host_action_to_board()}</IntentButton>
        </>
      );
    }
    // Особые шаги (кот, торги) — HostSpecial вместо этой панели.
  }

  if (!content) return null;
  return (
    <div role="group" aria-label={m.host_action_group()} className="flex h-16 shrink-0 items-center gap-4 overflow-x-auto overflow-y-hidden rounded-xl bg-stage px-6">
      {content}
    </div>
  );
}
