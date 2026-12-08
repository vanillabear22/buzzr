import { m } from '@/i18n';
import { motion, useReducedMotion } from 'motion/react';
import { Volume2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ScreenContentItem } from '../../../shared/game/index.ts';
import { cn } from '@/lib/utils';
import { layoutContent } from './layout.ts';
import { ImageBlock, PlaybackBlock } from './Media.tsx';
import { contentSequence, readingTimeMs } from './sequence.ts';

type ContentProps = {
  items: readonly ScreenContentItem[];
  soundOn: boolean;
  /** Колонка занимает свободную высоту: картинки и видео сжимаются, а не уходят под прокрутку. */
  fit?: boolean;
  /** Мелкий текст: комментарий под правильным ответом. */
  compact?: boolean;
};

export function Content(props: ContentProps) {
  // При обновлении счёта или таймера с сервера приходит новый массив с тем же контентом.
  return <ContentPlayback key={JSON.stringify(props.items)} {...props} />;
}

function ContentPlayback({ items, soundOn, fit = false, compact = false }: ContentProps) {
  const [start, setStart] = useState(0);
  const { end, waitingIndex } = contentSequence(items, start);
  const layout = layoutContent(items.slice(0, end), start);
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
          ? 'flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-4 text-center'
          : 'my-auto flex min-w-0 flex-col items-center gap-6 text-center'
      }
    >
      {layout.texts.map((text, i) => (
        <p key={i} className={cn('max-w-6xl shrink-0 leading-snug font-semibold text-balance wrap-anywhere', textSize(fit, compact))}>
          {text}
        </p>
      ))}
      {layout.replics.map((text, i) => (
        <p key={i} className={cn('max-w-5xl shrink-0 text-haze italic wrap-anywhere', textSize(fit, compact))}>
          {text}
        </p>
      ))}
      {layout.visuals.map((item) => item.kind === 'image' ? (
        <ImageBlock key={item.index} item={item} waiting={waitingIndex === item.index} onComplete={complete} fit={fit} />
      ) : (
        <PlaybackBlock key={item.index} item={item} waiting={waitingIndex === item.index} onComplete={complete} soundOn={soundOn} fit={fit} />
      ))}
      {layout.audios.map((item) => (
        <PlaybackBlock
          key={item.index}
          item={item}
          waiting={waitingIndex === item.index}
          onComplete={complete}
          soundOn={soundOn}
          showAudioLabel={item.index >= start}
        />
      ))}
      {layout.backgroundAudios.map((item) => (
        <PlaybackBlock key={item.index} item={item} waiting={waitingIndex === item.index} onComplete={complete} soundOn={soundOn} />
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
  return fit ? 'text-[clamp(2rem,4.5vh,3rem)]' : 'text-4xl md:text-5xl';
}

/** Кнопка «Включить звук»: одно нажатие разблокирует звук на всю сессию. */
export function SoundButton({ onEnable }: { onEnable: () => void }) {
  return (
    <button
      type="button"
      autoFocus
      onClick={onEnable}
      className="z-30 flex items-center gap-3 self-center rounded-2xl bg-paper px-6 py-4 text-xl font-bold text-ink focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-paper"
    >
      <Volume2 className="size-8" aria-hidden="true" />
      {m.game_sound_enable()}
    </button>
  );
}

export interface QuestionStageProps {
  /** Идентификатор для shared layout: тот же, что у ячейки табло. */
  layoutId: string;
  themeName: string;
  price: number;
  content: readonly ScreenContentItem[];
  answers: readonly string[] | null;
  answerContent: readonly ScreenContentItem[] | null;
  soundOn: boolean;
  onEnableSound: () => void;
  /** Строка статуса (кнопки открыты, таймер и т. п.), собирается экраном. */
  children?: React.ReactNode;
  /** Итог ответа («Борис +300») над правильным ответом, собирает экран. */
  result?: React.ReactNode;
}

/** Экран вопроса: раскрывается из ячейки табло (shared layout), на reveal показывает ответ. */
export function QuestionStage(props: QuestionStageProps) {
  const reduced = useReducedMotion();
  const { answers } = props;
  const displayedItems = answers ? props.answerContent ?? [] : props.content;
  const needsSound = layoutContent(displayedItems).hasSound;
  return (
    <motion.section
      layoutId={reduced ? undefined : props.layoutId}
      transition={{ duration: 0.3 }}
      className="relative m-3 flex min-h-0 flex-1 flex-col gap-4 self-stretch overflow-hidden rounded-3xl bg-stage p-4 md:m-6 md:gap-6 md:p-10 [@media(max-height:600px)]:m-2 [@media(max-height:600px)]:gap-2 [@media(max-height:600px)]:p-3"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 font-title">
        <h1 className="min-w-0 text-2xl font-bold wrap-anywhere text-haze md:text-4xl [@media(max-height:600px)]:text-2xl">{props.themeName}</h1>
        <p className="text-3xl font-black tabular-nums md:text-6xl [@media(max-height:600px)]:text-3xl">{props.price}</p>
      </header>

      {needsSound && !props.soundOn && <SoundButton onEnable={props.onEnableSound} />}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {answers ? (
          <motion.div
            initial={reduced ? false : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25 }}
            className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 text-center"
          >
            {props.result}
            <p className="shrink-0 text-[clamp(1.25rem,3vh,1.875rem)] text-haze">{m.game_correct_answer()}</p>
            {answers.map((answer, i) => (
              <p key={i} className="max-w-6xl shrink-0 text-[clamp(2rem,7vh,4.5rem)] leading-tight font-black text-balance wrap-anywhere">
                {answer}
              </p>
            ))}
            {displayedItems.length > 0 && <Content items={displayedItems} soundOn={props.soundOn} fit compact />}
          </motion.div>
        ) : (
          <Content key={props.layoutId} items={displayedItems} soundOn={props.soundOn} fit />
        )}
      </div>

      {props.children}
    </motion.section>
  );
}
