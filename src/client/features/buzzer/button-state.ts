import type { ButtonState } from '../../../shared/game/index.ts';
import { m } from '../../i18n/index.ts';

export interface ButtonSpec {
  label: string;
  /** Нажатие уходит на сервер. До открытия кнопок это фальстарт, решает сервер. */
  canPress: boolean;
}

const SPECS: Record<ButtonState, Omit<ButtonSpec, 'label'> & { label: () => string }> = {
  closed: { label: m.game_button_wait, canPress: true },
  open: { label: m.game_button_press, canPress: true },
  penalty: { label: m.game_button_false_start, canPress: false },
  pressed: { label: m.game_button_pressed, canPress: false },
  answering: { label: m.game_button_answering, canPress: false },
  excluded: { label: m.game_button_excluded, canPress: false },
};

/** `hostConnected: false` — ведущий отключился, кнопка неактивна до его возврата (Phone-HostGone). */
export function describeButton(state: ButtonState, hostConnected = true): ButtonSpec {
  if (!hostConnected) return { label: m.game_host_gone_wait(), canPress: false };
  const spec = SPECS[state];
  return { ...spec, label: spec.label() };
}
