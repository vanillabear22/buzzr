import { Clock, Users } from 'lucide-react';
import type { HostView, PlayerPublic } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { formatDelta, formatScore } from '@/lib/format';
import { playerBg, playerHex } from '@/lib/player-colors';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Kbd } from '@/ui/kbd';
import { PlayerAvatar } from '@/ui/player-avatar';
import { HOTKEY_ARIA, HOTKEY_LABELS } from './hotkeys.ts';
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
      disabled={busy}
      aria-keyshortcuts={hotkey && HOTKEY_ARIA[hotkey]}
      className={cn(
        'rounded-lg font-semibold',
        look === 'quiet' ? 'h-[34px] px-3 text-[13px] text-haze' : 'h-11 px-4 text-[15px]',
        look === 'wrong' && 'text-destructive',
      )}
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

function Status({ title, hint }: { title: React.ReactNode; hint?: string | undefined }) {
  return (
    <div role="status" className="flex min-w-0 flex-col gap-1">
      <span className="text-[17px] font-semibold">{title}</span>
      {hint && <span className="text-[13px] text-haze">{hint}</span>}
    </div>
  );
}

function IconBadge({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-haze [&_svg]:size-[22px]">{children}</span>;
}

const signedStake = (value: number) => <span className="font-mono">{formatScore(value)}</span>;
const signed = (delta: number) => <span className="font-mono">{formatDelta(delta)}</span>;

interface ActionBarProps {
  view: HostView;
  busy: boolean;
  /** Нет связи с сервером: показываем причину, почему кнопки неактивны. */
  offline?: boolean;
  run: Run;
  /** Что сейчас играет на общем экране (макет Host-Game-Media). */
  playing?: 'audio' | 'video' | undefined;
}

/** Панель шага под карточкой (макет Host-Game-*): что сейчас происходит и главное действие. */
export function ActionBar({ view, busy, offline = false, run, playing }: ActionBarProps) {
  const { phase, players } = view;
  const shared = { run, busy };
  const byId = (id: string | null | undefined): PlayerPublic | undefined => players.find((player) => player.id === id);
  let content: React.ReactNode = null;

  if (phase.kind === 'roundIntro') {
    content = (
      <>
        <Status title={m.host_phase_round_intro()} hint={m.host_panel_round_hint()} />
        <span className="flex-1" />
        <IntentButton intent={{ type: 'next' }} hotkey="next" {...shared}>{m.host_action_start_round()}</IntentButton>
      </>
    );
  } else if (phase.kind === 'finished') {
    content = (
      <>
        <Status title={m.host_action_play_again()} hint={m.host_panel_play_again_hint()} />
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
    const undo = (label: string) =>
      view.canUndo && (
        <IntentButton intent={{ type: 'undo' }} hotkey="undo" look="quiet" {...shared}>{label}</IntentButton>
      );

    if (step === 'reading') {
      const auto = view.settings.openButtons === 'auto';
      content = (
        <>
          <Status
            title={playing === 'video' ? m.host_panel_media_video_title()
              : playing === 'audio' ? m.host_panel_media_audio_title()
              : auto ? m.host_panel_auto_title() : m.host_panel_reading_title()}
            hint={auto ? m.host_panel_auto_hint() : playing ? m.host_panel_media_hint() : m.host_panel_reading_hint()}
          />
          <span className="flex-1" />
          {reveal('quiet')}
          <IntentButton intent={{ type: 'openButtons' }} hotkey="openButtons" {...shared}>
            {auto ? m.host_action_open_now() : m.host_action_open_buttons()}
          </IntentButton>
        </>
      );
    } else if (step === 'open') {
      content = (
        <>
          <Status title={m.host_phase_open()} hint={m.host_panel_open_hint()} />
          {phase.timer && <div className="ml-6"><StepTimer timer={phase.timer} label={m.host_timer_buzz()} /></div>}
          <span className="flex-1" />
          {reveal('main')}
        </>
      );
    } else if (step === 'answering') {
      const player = byId(phase.answeringId);
      const nominal = phase.board.themes[phase.themeIndex]?.cells.find((cell) => cell.questionIndex === phase.questionIndex)?.price ?? phase.price;
      content = (
        <>
          <div role="status" className={cn('flex flex-col gap-0.5 rounded-[10px] px-4 py-2.5 text-ink', player ? playerBg(player.color) : 'bg-haze')}>
            <span className="text-xs font-medium">{m.host_panel_answering()}</span>
            <span className="font-title text-xl font-bold">{player?.name ?? m.common_player_fallback()}</span>
          </div>
          {phase.solo && (
            <Status
              title={<>{m.host_panel_solo_stake()} {signedStake(phase.solo.win)}{nominal !== phase.solo.win && ` ${m.host_panel_solo_instead({ price: formatScore(nominal) })}`}</>}
              hint={m.host_panel_solo_hint({ win: formatDelta(phase.solo.win), lose: formatDelta(-phase.solo.lose) })}
            />
          )}
          {phase.timer && (
            <div className="ml-6">
              <StepTimer timer={phase.timer} label={m.host_timer_answering()} color={player ? playerHex(player.color) : undefined} />
            </div>
          )}
          <span className="flex-1" />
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
            hint={m.host_panel_await_hint()}
          />
          <span className="flex-1" />
          {reason !== 'noBuzz' && undo(m.host_action_undo_verdict())}
          {reveal('main')}
        </>
      );
    } else if (step === 'reveal') {
      const summary = phase.results
        .filter((result) => result.delta !== 0)
        .map((result) => `${byId(result.playerId)?.name ?? m.common_player_fallback()} ${formatDelta(result.delta)}`)
        .join(' · ');
      content = (
        <>
          <Status title={m.host_panel_reveal_title()} hint={summary || undefined} />
          <span className="flex-1" />
          {undo(m.host_toolbar_undo())}
          <IntentButton intent={{ type: 'next' }} hotkey="next" {...shared}>{m.host_action_to_board()}</IntentButton>
        </>
      );
    }
    // Особые шаги (кот, торги) — HostSpecial вместо этой панели.
  }

  if (!content) return null;
  return (
    <div role="group" aria-label={m.host_action_group()} className="flex shrink-0 flex-wrap items-center gap-4 rounded-xl bg-stage px-6 py-5">
      {content}
      {offline && (
        <p role="status" className="w-full text-sm text-destructive">
          {m.host_action_offline()}
        </p>
      )}
    </div>
  );
}
