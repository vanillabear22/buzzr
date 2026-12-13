import type { HostPhaseView } from '../../../shared/game/index.ts';
import type { ContentItem } from '../../../shared/pack/index.ts';

export interface ScreenClip {
  index: number;
  kind: 'audio' | 'video';
}

/** Аудио и видео контента: ими ведущий управляет на общем экране. */
function screenClips(items: readonly ContentItem[]): ScreenClip[] {
  return items.flatMap((item, index) => (item.kind === 'audio' || item.kind === 'video' ? [{ index, kind: item.kind }] : []));
}

/** Клипы, которые сейчас на общем экране: вопроса или, после показа, ответа. */
export function activeClips(phase: HostPhaseView): ScreenClip[] {
  if (phase.kind !== 'question' && phase.kind !== 'final') return [];
  const reveal = phase.step.kind === 'reveal';
  const answerOnScreen = phase.kind === 'question'
    ? reveal && phase.questionType !== 'secretNoQuestion'
    : reveal && phase.answerContent.some((item) => item.kind !== 'html');
  return screenClips(answerOnScreen ? phase.answerContent : phase.content);
}
