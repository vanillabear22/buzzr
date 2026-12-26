import { m } from '../../i18n/index.ts';

const TYPE_LABELS: Record<string, () => string> = {
  simple: () => m.host_type_simple(),
  stake: () => m.host_type_stake(),
  stakeAll: () => m.game_stake_all(),
  noRisk: () => m.host_type_no_risk(),
  secret: () => m.common_type_secret(),
  secretPublicPrice: () => m.common_type_secret_public_price(),
  secretNoQuestion: () => m.common_type_secret_no_question(),
  forAll: () => m.game_for_all(),
};

/** Неизвестный тип показываем как есть. */
export function questionTypeLabel(type: string): string {
  return TYPE_LABELS[type]?.() ?? type;
}
