import { z } from 'zod';
import { PackDraft, DraftIssue } from '../pack/draft.ts';
import { MediaPath } from '../pack/schema.ts';
import { ImportReport } from '../siq/report.ts';
import { HttpErrorCode } from './http.ts';

const id = z.string().regex(/^[a-f0-9]{32}$/);
const revision = z.int().positive();
const summary = z.object({
  id, revision, name: z.string(), updatedAt: z.iso.datetime(), questions: z.int().nonnegative(),
});
const attachment = z.object({ path: MediaPath, size: z.int().positive() });
const version = z.object({ id, revision });

/** JSON-часть HTTP API. Вложения и готовый архив передаются отдельно от документа. */
export const editor = {
  session: z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }),
  /** `issues` — число ошибок проверки: черновик с ошибками нельзя поставить в комнату. */
  library: z.array(summary.extend({ issues: z.int().nonnegative() })),
  document: summary.extend({ draft: PackDraft, media: z.array(attachment) }),
  params: z.object({ id }),
  save: version.extend({ draft: PackDraft }),
  remove: version,
  upload: attachment,
  media: z.object({ id, path: MediaPath }),
  previewImport: z.object({ importId: id, name: z.string(), report: ImportReport }),
  finishImport: z.object({ importId: id, confirm: z.boolean() }),
  export: version,
  /** Поставить снимок черновика в комнату ведущего. */
  play: version,
  failure: z.object({
    error: z.object({
      code: z.union([HttpErrorCode, z.enum(['revision_conflict', 'draft_invalid', 'export_failed', 'unsupported_media'])]),
      issues: z.array(DraftIssue).optional(),
    }),
  }),
};

export type DraftDocument = z.infer<typeof editor.document>;
export type DraftVersion = z.infer<typeof editor.export>;
export type DraftAttachment = z.infer<typeof editor.upload>;
export type EditorFailure = z.infer<typeof editor.failure>['error'];
