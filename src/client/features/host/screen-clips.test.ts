import { describe, expect, it } from 'vitest';
import type { HostPhaseView } from '../../../shared/game/index.ts';
import type { ContentItem } from '../../../shared/pack/index.ts';
import { activeClips } from './screen-clips.ts';

type QuestionPhase = Extract<HostPhaseView, { kind: 'question' }>;

const video: ContentItem = { kind: 'video', src: 'q.mp4', placement: 'screen', waitForFinish: true };
const audio: ContentItem = { kind: 'audio', src: 'a.mp3', placement: 'screen', waitForFinish: false };
const text: ContentItem = { kind: 'text', text: 'Что за город?', placement: 'screen' };

function phase(extra: Partial<QuestionPhase>): QuestionPhase {
  return {
    kind: 'question', round: { index: 0, name: 'Разминка' }, board: { themes: [] }, chooserId: null,
    themeIndex: 0, questionIndex: 0, themeName: 'Города', price: 400,
    step: { kind: 'reading', reason: null }, excluded: [], timer: null, buzzes: [], answeringId: null,
    solo: null, results: [], questionType: 'simple', secret: null, auction: null,
    controls: { kind: 'none' }, type: 'simple', content: [text, video], answers: [], wrongAnswers: [], answerContent: [audio], sources: [],
    ...extra,
  };
}

describe('activeClips', () => {
  it('до показа ответа — клипы вопроса с их индексами', () => {
    expect(activeClips(phase({}))).toEqual([{ index: 1, kind: 'video' }]);
  });

  it('после показа — клипы ответа', () => {
    expect(activeClips(phase({ step: { kind: 'reveal' } } as Partial<QuestionPhase>))).toEqual([{ index: 0, kind: 'audio' }]);
  });

  it('вне вопроса клипов нет', () => {
    expect(activeClips({ kind: 'board' } as HostPhaseView)).toEqual([]);
  });
});
