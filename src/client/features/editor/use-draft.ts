import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router';
import { editor, type DraftDocument } from '../../../shared/protocol/editor.ts';
import { type PackDraft } from '../../../shared/pack/draft.ts';
import { editorJson, editorMessage, EditorFailureError } from '@/lib/editor';
import { m } from '@/i18n';
import { createSaveQueue } from './save-queue.ts';

let counter = 0;
export const tempKey = () => 'tmp-' + ++counter;
export type Round = PackDraft['rounds'][number];
export type Theme = Round['themes'][number];
export type Cell = Theme['questions'][number];

export function newQuestion(price: number): Cell {
  return {
    id: tempKey(), price, type: 'simple', answers: [''], wrongAnswers: [], authors: [], sources: [],
    content: [{ kind: 'text', text: '', placement: 'screen' }], answerContent: [],
  };
}

export function useDraft(initial: DraftDocument) {
  const [draft, setDraft] = useState(initial.draft);
  const [paths, setPaths] = useState(() => new Set(initial.media.map((m) => m.path)));
  const [dirty, setDirty] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [uploading, setUploading] = useState(false);
  const [queue] = useState(() => createSaveQueue(initial, async (payload) =>
    editor.document.parse(await editorJson('save', payload))));
  const copied = useRef(false);

  function change(fn: (copy: PackDraft) => void) {
    setDraft(queue.change(fn));
    setDirty(true);
  }

  const flush = useCallback(async (): Promise<DraftDocument> => {
    try {
      const result = await queue.flush();
      if (!queue.dirty()) {
        setDraft(result.draft);
        setDirty(false);
      }
      setFailure(undefined);
      return result;
    } catch (error) {
      setFailure(error);
      throw error;
    }
  }, [queue]);

  useEffect(() => {
    if (!dirty || failure) return;
    const timer = window.setTimeout(() => { void flush().catch(() => {}); }, 500);
    return () => clearTimeout(timer);
  }, [draft, dirty, failure, flush]);

  useEffect(() => {
    function leave(e: BeforeUnloadEvent) {
      if ((queue.dirty() && !copied.current) || uploading) { e.preventDefault(); e.returnValue = true; }
    }
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [uploading, queue]);
  const blocker = useBlocker(() => (queue.dirty() && !copied.current) || uploading);
  useEffect(() => {
    if (blocker.state === 'blocked') {
      if (window.confirm(m.ed_leave())) blocker.proceed();
      else blocker.reset();
    }
  }, [blocker]);

  async function copy() {
    const result = editor.document.parse(await editorJson('copy', queue.snapshot()));
    copied.current = true;
    return result;
  }

  async function upload(file: File) {
    setUploading(true);
    try {
      const { path } = editor.upload.parse(await editorJson('upload/' + initial.id, file));
      setPaths((old) => new Set([...old, path]));
      return path;
    } finally { setUploading(false); }
  }
  return {
    draft, change, paths, uploading, upload, flush, copy, dirty,
    error: failure ? editorMessage(failure) : '',
    conflict: failure instanceof EditorFailureError && failure.detail.code === 'revision_conflict',
  };
}
