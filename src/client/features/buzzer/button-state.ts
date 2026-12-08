import type { ButtonState } from '../../../shared/game/index.ts';

/** Внешний вид кнопки: стили выбирает компонент, здесь только смысл. */
export type ButtonVariant = 'idle' | 'ready' | 'penalty' | 'pressed' | 'active' | 'out';

export interface ButtonSpec {
  label: string;
  variant: ButtonVariant;
  /** Нажатие уходит на сервер. До открытия кнопок это фальстарт, решает сервер. */
  canPress: boolean;
}

const SPECS: Record<ButtonState, ButtonSpec> = {
  closed: { label: 'Ждите', variant: 'idle', canPress: true },
  open: { label: 'ЖМИ!', variant: 'ready', canPress: true },
  penalty: { label: 'Фальстарт', variant: 'penalty', canPress: false },
  pressed: { label: 'Нажато', variant: 'pressed', canPress: false },
  answering: { label: 'Отвечайте!', variant: 'active', canPress: false },
  excluded: { label: 'Вы уже отвечали', variant: 'out', canPress: false },
};

export function describeButton(state: ButtonState): ButtonSpec {
  return SPECS[state];
}
