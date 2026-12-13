import type { HostPhaseView } from '../../../shared/game/index.ts';
import type { HostIntent } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { Button } from '@/ui/button';
import { HOTKEY_ARIA, HOTKEY_LABELS } from './hotkeys.ts';
import { Kbd } from './Kbd.tsx';

interface IntentButtonProps {
  intent: HostIntent;
  run: (intent: HostIntent) => Promise<boolean>;
  busy: boolean;
  /** Без клавиши — когда пробел на этом шаге занят главным действием. */
  hotkey?: keyof typeof HOTKEY_LABELS;
  variant?: React.ComponentProps<typeof Button>['variant'];
  children: React.ReactNode;
}

/**
 * Кнопка с подсказкой клавиши. После клика фокус снимается: иначе следующий пробел «нажал бы»
 * эту же кнопку ещё раз, а не действие шага.
 */
function IntentButton({ intent, run, busy, hotkey, variant = 'default', children }: IntentButtonProps) {
  return (
    <Button
      type="button"
      size="lg"
      variant={variant}
      disabled={busy}
      aria-keyshortcuts={hotkey && HOTKEY_ARIA[hotkey]}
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

interface ActionBarProps {
  phase: HostPhaseView;
  busy: boolean;
  /** Нет связи с сервером: показываем причину, почему кнопки неактивны. */
  offline?: boolean;
  run: (intent: HostIntent) => Promise<boolean>;
}

/** Во время вопроса действия занимают одни и те же места на панели. */
export function ActionBar({ phase, busy, offline = false, run }: ActionBarProps) {
  const shared = { run, busy };
  let content: React.ReactNode = null;

  if (phase.kind === 'roundIntro') {
    content = (
      <IntentButton key="next" intent={{ type: 'next' }} hotkey="next" {...shared}>
        {m.host_action_start_round()}
      </IntentButton>
    );
  } else if (phase.kind === 'finished') {
    content = (
      <Button type="button" size="lg" disabled={busy} onClick={() => void run({ type: 'playAgain' })}>
        {m.host_action_play_again()}
      </Button>
    );
  } else if (phase.kind === 'board') {
    content = <p className="text-sm text-muted-foreground">{m.host_action_board_hint()}</p>;
  } else if (phase.kind === 'question') {
    const step = phase.step.kind;
    const canReveal = step === 'reading' || step === 'open' || step === 'answering' || step === 'awaitReveal';
    content = (
      <>
        <IntentButton intent={{ type: 'openButtons' }} hotkey="openButtons" run={run} busy={busy || step !== 'reading'}>
          {m.host_action_open_buttons()}
        </IntentButton>
        <IntentButton intent={{ type: 'judge', correct: true }} hotkey="correct" run={run} busy={busy || step !== 'answering'}>
          {m.host_action_correct()}
        </IntentButton>
        <IntentButton intent={{ type: 'judge', correct: false }} hotkey="wrong" variant="destructive" run={run} busy={busy || step !== 'answering'}>
          {m.host_action_wrong()}
        </IntentButton>
        <IntentButton intent={{ type: 'reveal' }} hotkey={step === 'reading' ? undefined : 'reveal'} variant="outline" run={run} busy={busy || !canReveal}>
          {m.host_action_reveal()}
        </IntentButton>
        <IntentButton intent={{ type: 'next' }} hotkey="next" run={run} busy={busy || step !== 'reveal'}>
          {m.host_action_next()}
        </IntentButton>
      </>
    );
  }

  if (!content) return null;
  return (
    <div
      role="group"
      aria-label={m.host_action_group()}
      className="flex flex-wrap items-center gap-2 border-t border-border pt-3"
    >
      {content}
      {offline && (
        <p role="status" className="text-sm text-destructive">
          {m.host_action_offline()}
        </p>
      )}
    </div>
  );
}
