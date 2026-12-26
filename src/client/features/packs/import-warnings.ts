import { m } from '../../i18n/index.ts';
import type { ImportWarning, ImportWarningCode } from '../../../shared/protocol/index.ts';

/** Параметры предупреждения; отсутствующие подставляются пустой строкой. */
const PARAM_NAMES = ['type', 'round', 'reason', 'value', 'name', 'file', 'folder', 'target', 'price'] as const;
type WarningParams = Record<(typeof PARAM_NAMES)[number], string | number>;

const WARNING_TEXTS: Record<ImportWarningCode, (params: WarningParams) => string> = {
  unknown_question_type: (p) => m.import_unknown_question_type({ type: p.type }),
  unsupported_question_type: (p) => m.import_unsupported_question_type({ type: p.type }),
  unknown_round_type: (p) => m.import_unknown_round_type({ type: p.type, round: p.round }),
  unsupported_param: (p) => {
    switch (p.reason) {
      case 'invalid_value': return m.import_param_invalid_value({ value: p.value, name: p.name });
      case 'invalid_format': return m.import_param_invalid_format({ name: p.name });
      case 'unsupported': return m.import_param_unsupported({ name: p.name });
      default: return m.import_param_unknown({ name: p.name });
    }
  },
  missing_media: (p) => m.import_missing_media({ file: p.file, folder: p.folder }),
  unsupported_media: (p) => m.import_unsupported_media({ file: p.file, folder: p.folder }),
  external_media: (p) => p.target === 'logo' ? m.import_external_logo() : m.import_external_media({ value: p.value }),
  unknown_content_type: (p) => m.import_unknown_content_type({ type: p.type }),
  invalid_price: (p) => m.import_invalid_price({ price: p.price }),
  empty_question_removed: (p) => p.reason === 'negative_price' ? m.import_empty_question_negative() : m.import_empty_question(),
  empty_theme_removed: () => m.import_empty_theme_removed(),
  empty_round_removed: () => m.import_empty_round_removed(),
  unsafe_media_path: (p) => m.import_unsafe_media_path({ file: p.file }),
  final_not_last: () => m.import_final_not_last(),
  custom_script: () => m.import_custom_script(),
};

/** Текст предупреждения импорта по его коду и параметрам. */
export function warningText({ code, params, message }: ImportWarning): string {
  if (!params && message) return message;
  const flat = Object.fromEntries(PARAM_NAMES.map((name) => [name, params?.[name] ?? ''])) as WarningParams;
  return WARNING_TEXTS[code](flat);
}

/** Строка отчёта: текст и цены вопросов, где оно встретилось (пусто — предупреждение без вопроса). */
interface WarningLine { text: string; prices: number[] }
/** Предупреждения одной темы (или раунда без темы): `place` — «раунд · тема». */
export interface WarningGroup { key: string; place: string; lines: WarningLine[] }

/** Группы по раунду и теме в порядке пакета, группы без темы — в начале; внутри одинаковые тексты сливаются. */
export function groupWarnings(warnings: readonly ImportWarning[]): WarningGroup[] {
  const groups = new Map<string, WarningGroup & { themed: boolean; byText: Map<string, number[]> }>();
  for (const warning of warnings) {
    const { round, theme, question } = warning.location ?? {};
    const key = JSON.stringify([round, theme]);
    let group = groups.get(key);
    if (!group) {
      group = { key, place: [round, theme].filter(Boolean).join(' · '), lines: [], themed: theme !== undefined, byText: new Map() };
      groups.set(key, group);
    }
    const text = warningText(warning);
    let prices = group.byText.get(text);
    if (!prices) {
      prices = [];
      group.byText.set(text, prices);
      group.lines.push({ text, prices });
    }
    if (question !== undefined) prices.push(question);
  }
  return [...groups.values()]
    .sort((a, b) => Number(a.themed) - Number(b.themed))
    .map(({ key, place, lines }) => ({ key, place, lines }));
}
