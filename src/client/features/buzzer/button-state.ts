import type { ButtonState } from '../../../shared/game/index.ts';
import { m } from '../../i18n/index.ts';

/** Внешний вид кнопки: стили выбирает компонент, здесь только смысл. */
export type ButtonVariant = 'idle' | 'ready' | 'penalty' | 'pressed' | 'active' | 'out';

export interface ButtonSpec {
  label: string;
  variant: ButtonVariant;
  /** Нажатие уходит на сервер. До открытия кнопок это фальстарт, решает сервер. */
  canPress: boolean;
}

const SPECS: Record<ButtonState, Omit<ButtonSpec, 'label'> & { label: () => string }> = {
  closed: { label: m.game_button_wait, variant: 'idle', canPress: true },
  open: { label: m.game_button_press, variant: 'ready', canPress: true },
  penalty: { label: m.game_button_false_start, variant: 'penalty', canPress: false },
  pressed: { label: m.game_button_pressed, variant: 'pressed', canPress: false },
  answering: { label: m.game_button_answering, variant: 'active', canPress: false },
  excluded: { label: m.game_button_excluded, variant: 'out', canPress: false },
};

export function describeButton(state: ButtonState): ButtonSpec {
  const spec = SPECS[state];
  return { ...spec, label: spec.label() };
}
