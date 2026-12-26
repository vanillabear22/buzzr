import { FitBox } from '@/ui/fit-box';
import { StageText } from '@/ui/stage-text';
import { m } from '@/i18n';
import { motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { screenReportsShown, type AnswerResultView, type OptionView, type PlayerPublic, type ScreenContentItem, type TimerView } from '../../../shared/game/index.ts';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { cn } from '@/lib/utils';
import { layoutContent } from './layout.ts';
import { ImageBlock, PlaybackBlock } from './Media.tsx';
import { Options } from './Options.tsx';
import { contentSequence, groupReadingMs, optionsShown } from './sequence.ts';
import type { ScreenPlayback } from './use-media-playback.ts';

type ContentProps = {
  items: readonly ScreenContentItem[];
  media: ScreenPlayback;
  /** Правильные ответы, которые уже видны рядом: их текст в контенте не повторяется. */
  answers?: readonly string[] | null;
  options?: readonly OptionView[];
  results?: readonly Pick<AnswerResultView, 'playerId' | 'correct' | 'answer'>[];
  /** Групповой вопрос: показать у вариантов, кто их выбрал. */
  players?: readonly PlayerPublic[] | undefined;
  /** Варианты видны сразу, а не по одному после вопроса. */
  optionsNow?: boolean;
  /** Кадры ведёт сервер: какие элементы видны сейчас. Без них порядок ведёт сам экран. */
  frames?: { start: number; end: number } | null;
  /** Правильный ответ над контентом: тексты контента становятся мелким пояснением. */
  children?: React.ReactNode;
};

export function Content(props: ContentProps) {
  // При обновлении счёта или таймера с сервера приходит новый массив с тем же контентом.
  return <ContentPlayback key={JSON.stringify([props.media.context, props.items])} {...props} />;
}

function ContentPlayback({ items, media, answers, options = [], results = [], players, optionsNow = false, frames = null, children }: ContentProps) {
  const [ownStart, setStart] = useState(0);
  const [aspects, setAspects] = useState<Readonly<Record<number, number>>>({});
  const { start, end, waitingIndex } = frames ? { ...frames, waitingIndex: -1 } : { start: ownStart, ...contentSequence(items, ownStart) };
  const last = end === items.length;
  const shown = optionsShown(last, optionsNow);
  const optionsBlock = options.length > 0 && shown !== 'hidden'
    ? <Options options={options} results={results} players={players} stagger={shown === 'stagger'} />
    : null;
  const rightOption = options.flatMap(({ item, correct }) => (correct && item.kind === 'text' ? [item.text] : []));
  const layout = layoutContent(items.slice(0, end), start, [...(answers ?? []), ...rightOption]);
  // Звук без картинки: на экране эквалайзер последнего клипа.
  const audios = [...layout.audios, ...layout.backgroundAudios];
  const equalizerIndex = layout.visuals.length === 0 ? Math.max(...audios.map((item) => item.index)) : null;
  const compact = Boolean(children);
  // Варианты-картинки и сами занимают всю ширину: картинку вопроса рядом не ставим.
  const imageOptions = options.some(({ item }) => item.kind !== 'text');
  const hasText = compact || layout.texts.length > 0 || layout.replics.length > 0;
  // Узкие картинки рядом с текстом выходят крупнее, чем под ним. Пока размеры не известны — под ним.
  const totalAspect = layout.visuals.reduce((sum, item) => sum + (aspects[item.index] ?? Infinity), 0);
  // shortcut: при смене размера окна пересчитается со следующим обновлением экрана, слушать resize — если станет заметно.
  const beside = (hasText || optionsBlock !== null) && !imageOptions && layout.visuals.length > 0 && totalAspect < 0.8 * (window.innerWidth / window.innerHeight);
  // До трёх — в ряд, ширина по пропорциям; больше — два ряда поровну.
  const visualColumns = layout.visuals.length <= 3
    ? layout.visuals.map((item) => `minmax(0, ${Math.round((aspects[item.index] ?? 1) * 100)}fr)`).join(' ')
    : `repeat(${Math.ceil(layout.visuals.length / 2)}, minmax(0, 1fr))`;
  // Картинки и видео в приоритете: короткий текст над ними не раздуваем.
  const maxHeight = options.length > 0 ? (layout.visuals.length > 0 || imageOptions ? 0.07 : 0.1) : beside ? 0.16 : layout.visuals.length > 0 ? 0.1 : audios.length > 0 ? 0.15 : 0.22;
  // Конец показа вопроса сервер ждёт, только если в нём есть звук или видео.
  const reports = !answers && !frames && screenReportsShown(items);
  const { reportShown } = media;
  const complete = useCallback(() => {
    if (!last) setStart((previous) => Math.max(previous, waitingIndex + 1));
    else if (reports) reportShown();
  }, [last, reportShown, reports, waitingIndex]);
  const saveAspect = useCallback((index: number, aspect: number) => {
    setAspects((previous) => ({ ...previous, [index]: aspect }));
  }, []);
  const readingMs = groupReadingMs(items, { start, end, waitingIndex });

  useEffect(() => {
    if (readingMs === null) return;
    const timer = window.setTimeout(complete, readingMs);
    return () => window.clearTimeout(timer);
  }, [readingMs, complete]);

  return (
    <FitBox
      maxHeight={maxHeight}
      maxWidth={beside ? 0.05 : maxHeight / 2}
      className={cn('flex-1 text-center', beside ? 'flex-row items-center-safe gap-[calc(var(--u)*48)]' : 'items-center gap-[calc(var(--u)*18)]')}
    >
      {(hasText || (beside && optionsBlock)) && (
        <div className={cn('flex max-w-full shrink-0 flex-col items-center gap-[calc(var(--u)*18)]', beside && 'min-w-0 flex-1 shrink')}>
          {children}
          {layout.texts.map((text, i) => (
            <StageText key={i} compact={compact}>{text}</StageText>
          ))}
          {layout.replics.map((text, i) => (
            <StageText key={i} compact={compact} replic>{text}</StageText>
          ))}
          {beside && optionsBlock}
        </div>
      )}
      {layout.visuals.length > 0 && (
        <div
          style={{ gridTemplateColumns: visualColumns, aspectRatio: beside ? totalAspect : undefined }}
          className={cn('grid auto-rows-[minmax(0,1fr)] gap-6', beside ? 'h-full max-w-[60%] shrink-0' : 'min-h-[60%] w-full flex-1 in-data-tight:min-h-[30%]')}
        >
          {layout.visuals.map((item) => item.kind === 'image' ? (
            <ImageBlock
              key={item.index}
              item={item}
              waiting={waitingIndex === item.index}
              onComplete={complete}
              onAspect={saveAspect}
            />
          ) : (
            <PlaybackBlock
              key={item.index}
              item={item}
              waiting={waitingIndex === item.index}
              onComplete={complete}
              onAspect={saveAspect}
              media={media}
            />
          ))}
        </div>
      )}
      {!beside && optionsBlock}
      {audios.map((item) => (
        <PlaybackBlock
          key={item.index}
          item={item}
          waiting={waitingIndex === item.index}
          onComplete={complete}
          media={media}
          showAudioLabel={item.index >= start}
          equalizer={item.index === equalizerIndex}
        />
      ))}
    </FitBox>
  );
}

export interface QuestionStageProps {
  /** Идентификатор для shared layout: тот же, что у ячейки табло. */
  layoutId: string;
  theme: string;
  price: number;
  /** Пусто, пока сервер не открыл вопрос: в карточке тема и цена. */
  items: readonly ScreenContentItem[];
  answers: readonly string[] | null;
  options: readonly OptionView[];
  optionsNow: boolean;
  frames: { start: number; end: number } | null;
  results: readonly Pick<AnswerResultView, 'playerId' | 'correct' | 'answer'>[];
  /** Групповой вопрос: показать у вариантов, кто их выбрал. */
  players?: readonly PlayerPublic[] | undefined;
  media: ScreenPlayback;
  /** Полоса времени сверху карточки (окно кнопки или ответ). */
  timer: TimerView | null;
  /** Цвет отвечающего: рамка карточки и полоса времени. Вопрос при этом не перекрывается. */
  answererColor?: string | undefined;
  /** Содержимое карточки для особого вопроса. */
  cover?: React.ReactNode;
  /** Строка под вопросом (особые вопросы), собирает экран. */
  children?: React.ReactNode;
}

/** Карточка вопроса на общем экране (Main, TV-*): раскрывается из ячейки табло (shared layout), на reveal показывает ответ. */
export function QuestionStage(props: QuestionStageProps) {
  const reduced = useReducedMotion();
  const { answers, items, media, options, optionsNow, answererColor, results } = props;
  const [mainAnswer = '', ...otherAnswers] = answers ?? [];
  const countdown = useCountdown(props.timer);
  const [verdict, setVerdict] = useState<{ count: number; correct: boolean | null }>({
    count: results.length,
    correct: null,
  });
  if (results.length !== verdict.count) {
    setVerdict({
      count: results.length,
      // несколько сразу — раскрыт групповой вопрос, общего вердикта у него нет
      correct: results.length === verdict.count + 1 ? results.at(-1)?.correct ?? null : null,
    });
  }
  // Вопрос — одно видео: кадр на всю карточку, без полей (макет TV-Video).
  const layout = layoutContent(items);
  const bleed = !answers && !props.cover && options.length === 0 && layout.texts.length === 0 && layout.replics.length === 0
    && layout.visuals.length === 1 && layout.visuals[0]?.kind === 'video';
  return (
    <motion.section
      layoutId={reduced ? undefined : props.layoutId}
      transition={{ duration: 0.3 }}
      style={answererColor ? { outline: `6px solid ${answererColor}` } : undefined}
      className={cn('relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[calc(var(--u)*32)]', bleed ? 'bg-[#0D0B18]' : 'bg-stage')}
    >
      <div role="status" className="sr-only">
        {verdict.correct !== null && (
          <span key={verdict.count}>{verdict.correct ? m.game_correct_sr() : m.game_wrong_sr()}</span>
        )}
      </div>
      {verdict.correct !== null && (
        <motion.div
          key={verdict.count}
          aria-hidden="true"
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ delay: 0.6, duration: reduced ? 0 : 0.3 }}
          className={cn(
            'pointer-events-none absolute inset-0 z-30 rounded-[inherit] border-[6px]',
            verdict.correct ? 'border-emerald-400' : 'border-destructive',
          )}
        />
      )}
      {countdown && (
        <div aria-hidden="true" className="absolute inset-x-0 top-0 z-10 h-2.5 bg-muted">
          <div className="timer-fill h-full bg-primary" style={{ transform: `scaleX(${countdown.fraction})`, ...(answererColor ? { backgroundColor: answererColor } : {}) }} />
        </div>
      )}
      <div className={cn('flex min-h-0 flex-1 flex-col', !bleed && 'px-20 py-16')}>
        {props.cover ? (
          props.cover
        ) : answers ? (
          <motion.div
            initial={reduced ? false : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25 }}
            className="flex min-h-0 flex-1 flex-col"
          >
            {options.length > 0 ? <Content items={items} media={media} answers={answers} options={options} results={results} players={props.players} optionsNow /> : (
              <Content items={items} media={media} answers={answers}>
                <p className="max-w-full shrink-0 font-title leading-[1.1] font-bold text-balance">{mainAnswer}</p>
                {otherAnswers.length > 0 && <StageText compact>{otherAnswers.join(' · ')}</StageText>}
              </Content>
            )}
          </motion.div>
        ) : items.length === 0 ? (
          <FitBox maxHeight={0.22} maxWidth={0.0875} className="flex-1 items-center gap-[0.35em] text-center">
            <p className="max-w-full font-title leading-[1.1] font-bold text-balance">{props.theme}</p>
            <p className="font-title leading-none font-bold text-haze tabular-nums">{props.price}</p>
          </FitBox>
        ) : (
          <Content key={props.layoutId} items={items} media={media} options={options} results={results} optionsNow={optionsNow} frames={props.frames} />
        )}
        {props.children}
      </div>
    </motion.section>
  );
}
