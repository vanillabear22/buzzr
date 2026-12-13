import { GameSettings } from '../../../shared/game/index.ts';

/** Числовые поля настроек. Границы берутся из Zod-схемы, не дублируются. */
export type NumericSettingKey = {
  [K in keyof GameSettings]: GameSettings[K] extends number ? K : never;
}[keyof GameSettings];

export interface FieldBounds {
  min: number;
  max: number;
}

export function fieldBounds(key: NumericSettingKey): FieldBounds {
  const field = GameSettings.shape[key];
  // поля, добавленные позже, обёрнуты в `.default` для старых вкладок
  const schema = 'unwrap' in field ? field.unwrap() : field;
  return { min: schema.minValue ?? 0, max: schema.maxValue ?? Number.MAX_SAFE_INTEGER };
}

export type ParsedField = { ok: true; value: number } | { ok: false };

/** Строка из поля ввода → число, прошедшее схему поля. Пустая строка и дроби не проходят. */
export function parseField(key: NumericSettingKey, raw: string): ParsedField {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return { ok: false };
  const result = GameSettings.shape[key].safeParse(Number(text));
  return result.success ? { ok: true, value: result.data } : { ok: false };
}

/** Настройки с одним изменённым полем; `null`, если значение не изменилось или не прошло схему. */
export function withField(current: GameSettings, key: NumericSettingKey, raw: string): GameSettings | null {
  const parsed = parseField(key, raw);
  if (!parsed.ok || parsed.value === current[key]) return null;
  return { ...current, [key]: parsed.value };
}
