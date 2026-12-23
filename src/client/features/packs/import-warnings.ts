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
};

/** Текст предупреждения импорта по его коду и параметрам. */
export function warningText({ code, params, message }: ImportWarning): string {
  if (!params && message) return message;
  const flat = Object.fromEntries(PARAM_NAMES.map((name) => [name, params?.[name] ?? ''])) as WarningParams;
  return WARNING_TEXTS[code](flat);
}

/** Контекст предупреждения: раунд · тема · «Вопрос за N». */
export function warningContext({ location }: ImportWarning): string {
  return [location?.round, location?.theme, location?.question === undefined ? null : m.import_location_question({ price: location.question })]
    .filter(Boolean).join(' · ');
}
