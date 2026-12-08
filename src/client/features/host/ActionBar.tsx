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
  hotkey: keyof typeof HOTKEY_LABELS;
  variant?: React.ComponentProps<typeof Button>['variant'];
  children: React.ReactNode;
}

/**
 * Кнопка с подсказкой клавиши. После клика фокус снимается: иначе следующий пробел «нажал бы»
 * эту же кнопку ещё раз, а не действие шага.
 */
export function IntentButton({ intent, run, busy, hotkey, variant = 'default', children }: IntentButtonProps) {
  return (
    <Button
      type="button"
      size="lg"
      variant={variant}
      disabled={busy}
      aria-keyshortcuts={HOTKEY_ARIA[hotkey]}
      onClick={(event) => {
        event.currentTarget.blur();
        void run(intent);
      }}
    >
      {children}
      <Kbd>{HOTKEY_LABELS[hotkey]()}</Kbd>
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

/** Действия текущего шага. Липкая панель внизу: всегда под рукой при длинном вопросе. */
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
    switch (phase.step.kind) {
      case 'reading':
        content = (
          <>
            <IntentButton key="open" intent={{ type: 'openButtons' }} hotkey="openButtons" {...shared}>
              {m.host_action_open_buttons()}
            </IntentButton>
            <IntentButton key="reveal" intent={{ type: 'reveal' }} hotkey="reveal" variant="outline" {...shared}>
              {m.host_action_reveal()}
            </IntentButton>
          </>
        );
        break;
      case 'open':
        content = (
          <IntentButton key="reveal" intent={{ type: 'reveal' }} hotkey="reveal" variant="outline" {...shared}>
            {m.host_action_reveal()}
          </IntentButton>
        );
        break;
      case 'answering':
        content = (
          <>
            <IntentButton key="correct" intent={{ type: 'judge', correct: true }} hotkey="correct" {...shared}>
              {m.host_action_correct()}
            </IntentButton>
            <IntentButton key="wrong" intent={{ type: 'judge', correct: false }} hotkey="wrong" variant="destructive" {...shared}>
              {m.host_action_wrong()}
            </IntentButton>
            <IntentButton key="reveal" intent={{ type: 'reveal' }} hotkey="reveal" variant="outline" {...shared}>
              {m.host_action_reveal()}
            </IntentButton>
          </>
        );
        break;
      case 'awaitReveal':
        content = (
          <IntentButton key="reveal" intent={{ type: 'reveal' }} hotkey="reveal" {...shared}>
            {m.host_action_reveal()}
          </IntentButton>
        );
        break;
      case 'reveal':
        content = (
          <IntentButton key="next" intent={{ type: 'next' }} hotkey="next" {...shared}>
            {m.host_action_next()}
          </IntentButton>
        );
        break;
    }
  }

  if (!content) return null;
  return (
    <div
      role="group"
      aria-label={m.host_action_group()}
      className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-2 border-t border-border bg-background/95 px-1 py-3 backdrop-blur"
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
