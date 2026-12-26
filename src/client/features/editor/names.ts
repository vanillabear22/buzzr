import { m } from '../../i18n/index.ts';
import type { z } from 'zod';
import type { DraftIssue, PackDraft } from '../../../shared/pack/draft.ts';

export const names = {
  simple: m.ed_simple(), stake: m.ed_stake(), noRisk: m.ed_no_risk(),
  secret: m.common_type_secret(), secretPublicPrice: m.common_type_secret_public_price(),
  secretNoQuestion: m.common_type_secret_no_question(),
  forAll: m.game_for_all(), stakeAll: m.game_stake_all(),
};

export type Issue = z.infer<typeof DraftIssue>;
const issueText = {
  required: m.ed_required(), invalid_price: m.ed_bad_price(),
  standard_required: m.ed_need_round(), final_position: m.ed_last(),
  final_count: m.ed_one(), final_type: m.ed_normal(),
  invalid_range: m.ed_bad_range(), missing_media: m.ed_missing(),
  unsupported_media: m.ed_bad_media(), duplicate_id: m.ed_duplicate_id(),
  invalid_options: m.ed_bad_options(),
};

/** Поле узла, к которому относится ошибка: последний строковый шаг пути. */
const issueField = (issue: Issue) => String(issue.path.findLast((x) => typeof x === 'string'));

/** Причина, понятная рядом с полем или в карточке узла без поля. */
function issueMessage(issue: Issue) {
  const field = issueField(issue);
  if (issue.code === 'required' && field === 'themes') return m.ed_need_theme();
  if (issue.code === 'required' && field === 'questions') return m.ed_need_question();
  return issueText[issue.code];
}

/** Ошибки узла по полям. */
export function issueMap(issues: Issue[], nodeId: string | null) {
  const map: Record<string, string[]> = {};
  for (const issue of issues) {
    if (issue.nodeId !== nodeId) continue;
    (map[issueField(issue)] ??= []).push(issueMessage(issue));
  }
  return map;
}

/** Идентификаторы выделенного узла и всего, что в нём лежит: [раунд, тема, вопрос], -1 — не выбран. */
export function subtree(draft: PackDraft, [ri, ti, qi]: readonly [number, number, number]) {
  const round = draft.rounds[ri];
  const theme = round?.themes[ti];
  const node = ti < 0 ? round : qi < 0 ? theme : theme?.questions[qi];
  if (!node) return [];
  const inner = 'themes' in node ? node.themes.flatMap((t) => [t.id, ...t.questions.map((q) => q.id)])
    : 'questions' in node ? node.questions.map((q) => q.id) : [];
  return [node.id, ...inner];
}
