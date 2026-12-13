import { m } from '@/i18n';
import { motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import type { ScreenContentItem, TimerView } from '../../../shared/game/index.ts';
import { useCountdown } from '@/lib/hooks/use-countdown';
import { cn } from '@/lib/utils';
import { sizeByLength } from '@/lib/format';
import { layoutContent } from './layout.ts';
import { ImageBlock, PlaybackBlock } from './Media.tsx';
import { contentSequence, readingTimeMs } from './sequence.ts';
import type { ScreenPlayback } from './use-media-playback.ts';

type ContentProps = {
  items: readonly ScreenContentItem[];
  media: ScreenPlayback;
  /** Колонка занимает свободную высоту: картинки и видео сжимаются, а не уходят под прокрутку. */
  fit?: boolean;
  /** Мелкий текст: комментарий под правильным ответом. */
  compact?: boolean;
  children?: React.ReactNode;
};

export function Content(props: ContentProps) {
  // При обновлении счёта или таймера с сервера приходит новый массив с тем же контентом.
  return <ContentPlayback key={JSON.stringify([props.media.context, props.items])} {...props} />;
}

function ContentPlayback({ items, media, fit = false, compact = false, children }: ContentProps) {
  const [start, setStart] = useState(0);
  const { end, waitingIndex } = contentSequence(items, start);
  const layout = layoutContent(items.slice(0, end), start);
  const grouped = Boolean(children) || layout.texts.length > 0 || layout.replics.length > 0 || layout.visuals.length > 1;
  const mediaFit = fit && (grouped ? 'center' : true);
  const complete = useCallback(() => {
    setStart((previous) => Math.max(previous, waitingIndex + 1));
  }, [waitingIndex]);
  const waitingItem = items[waitingIndex];
  const readingMs = waitingItem?.kind === 'text' ? readingTimeMs(waitingItem) : null;

  useEffect(() => {
    if (readingMs === null) return;
    const timer = window.setTimeout(complete, readingMs);
    return () => window.clearTimeout(timer);
  }, [readingMs, complete]);

  return (
    <div
      className={
        fit
          ? 'flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center-safe gap-[18px] text-center'
          : 'my-auto flex min-w-0 flex-col items-center gap-6 text-center'
      }
    >
      {children}
      {layout.texts.map((text, i) => (
        <p key={i} className={cn('max-w-6xl shrink-0 leading-snug font-semibold text-pretty wrap-anywhere', textSize(fit, compact))}>
          {text}
        </p>
      ))}
      {layout.replics.map((text, i) => (
        <p key={i} className={cn('max-w-5xl shrink-0 text-haze italic wrap-anywhere', textSize(fit, compact))}>
          {text}
        </p>
      ))}
      {layout.visuals.map((item) => item.kind === 'image' ? (
        <ImageBlock key={item.index} item={item} waiting={waitingIndex === item.index} onComplete={complete} fit={mediaFit} />
      ) : (
        <PlaybackBlock key={item.index} item={item} waiting={waitingIndex === item.index} onComplete={complete} media={media} fit={mediaFit} />
      ))}
      {layout.audios.map((item) => (
        <PlaybackBlock
          key={item.index}
          item={item}
          waiting={waitingIndex === item.index}
          onComplete={complete}
          media={media}
          showAudioLabel={item.index >= start}
        />
      ))}
      {layout.backgroundAudios.map((item) => (
        <PlaybackBlock key={item.index} item={item} waiting={waitingIndex === item.index} onComplete={complete} media={media} />
      ))}
    </div>
  );
}

/**
 * Размер текста контента. В режиме `fit` он зависит от высоты окна, чтобы медиа хватило места:
 * текст вопроса не мельче 32 px (читается с 3 м), комментарий к ответу — от 24 px.
 */
function textSize(fit: boolean, compact: boolean): string {
  if (compact) return 'text-[clamp(1.5rem,3.5vh,2.5rem)]';
  return fit ? 'text-[clamp(2rem,6.4vh,4.5rem)] leading-[1.28] font-medium' : 'text-4xl md:text-5xl';
}

/** Ответ на экране мельчает с длиной, но не ниже 32 px. */
function screenAnswerSize(answer: string): string {
  return sizeByLength(answer, [40, 90, 160], [
    'text-[clamp(2.5rem,6.7vh,5rem)]',
    'text-[clamp(2rem,5vh,3.75rem)]',
    'text-[clamp(2rem,4vh,3rem)]',
    'text-[clamp(2rem,3.2vh,2.5rem)]',
  ]);
}

export interface QuestionStageProps {
  /** Идентификатор для shared layout: тот же, что у ячейки табло. */
  layoutId: string;
  items: readonly ScreenContentItem[];
  answers: readonly string[] | null;
  results: readonly { correct: boolean }[];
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
  const { answers, items, media, answererColor, results } = props;
  const countdown = useCountdown(props.timer);
  const [verdict, setVerdict] = useState<{ count: number; correct: boolean | null }>({
    count: results.length,
    correct: null,
  });
  if (results.length !== verdict.count) {
    setVerdict({
      count: results.length,
      correct: results.length > verdict.count ? results.at(-1)?.correct ?? null : null,
    });
  }
  // Вопрос — одно видео: кадр на всю карточку, без полей (макет TV-Video).
  const layout = layoutContent(items);
  const bleed = !answers && !props.cover && layout.texts.length === 0 && layout.replics.length === 0
    && layout.visuals.length === 1 && layout.visuals[0]?.kind === 'video';
  return (
    <motion.section
      layoutId={reduced ? undefined : props.layoutId}
      transition={{ duration: 0.3 }}
      style={answererColor ? { outline: `6px solid ${answererColor}` } : undefined}
      className={cn('relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[32px]', bleed ? 'bg-[#0D0B18]' : 'bg-stage')}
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
          <div className="h-full bg-primary" style={{ width: `${countdown.fraction * 100}%`, ...(answererColor ? { backgroundColor: answererColor } : {}) }} />
        </div>
      )}
      <div className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto', !bleed && 'p-6 lg:px-20 lg:py-16 [@media(max-height:600px)]:p-4')}>
        {props.cover ? (
          props.cover
        ) : answers ? (
          <motion.div
            initial={reduced ? false : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25 }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <Content items={items} media={media} fit compact>
              {answers.map((answer, i) => (
                <p key={i} className={cn('max-w-full shrink-0 font-title leading-[1.1] font-bold text-balance wrap-anywhere', screenAnswerSize(answer))}>
                  {answer}
                </p>
              ))}
            </Content>
          </motion.div>
        ) : (
          <Content key={props.layoutId} items={items} media={media} fit />
        )}
        {props.children}
      </div>
    </motion.section>
  );
}
