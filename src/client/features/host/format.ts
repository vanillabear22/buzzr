/** 120 → «+0,12 с». */
export function formatLag(ms: number): string {
  return `+${(ms / 1000).toFixed(2).replace('.', ',')} с`;
}

/** Остаток таймера в целых секундах, округление вверх: 0 показываем, только когда время вышло. */
export function formatSeconds(ms: number): string {
  return `${Math.ceil(ms / 1000)} с`;
}

/** Счёт со знаком минус «−» (не дефис) и разделителем тысяч. */
export function formatScore(score: number): string {
  const text = new Intl.NumberFormat('ru-RU').format(Math.abs(score));
  return score < 0 ? `−${text}` : text;
}

const TYPE_LABELS: Record<string, string> = {
  simple: 'Обычный',
  stake: 'Аукцион',
  stakeAll: 'Ва-банк',
  noRisk: 'Без риска',
  secret: 'Секрет',
  secretPublicPrice: 'Секрет с открытой ценой',
  secretNoQuestion: 'Секрет без вопроса',
};

/** Неизвестный тип показываем как есть. */
export function questionTypeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type;
}

/** Ввод счёта: целое со знаком, иначе `null`. */
export function parseScoreInput(input: string): number | null {
  const text = input.trim().replace('−', '-');
  if (!/^-?\d{1,8}$/.test(text)) return null;
  return Number(text);
}
