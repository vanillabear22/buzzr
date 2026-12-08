import { motion, useReducedMotion } from 'motion/react';
import { Volume2 } from 'lucide-react';
import type { ScreenContentItem } from '../../../shared/game/index.ts';
import { layoutContent } from './layout.ts';
import { AudioBlock, VisualBlock } from './Media.tsx';

/**
 * Контент вопроса: текст (от 32 px), изображение, аудио, видео. Фоновое аудио играет без блока.
 */
export function Content({ items, soundOn }: { items: readonly ScreenContentItem[]; soundOn: boolean }) {
  const layout = layoutContent(items);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 text-center">
      {layout.texts.map((text, i) => (
        <p key={i} className="max-w-6xl text-5xl leading-snug font-semibold text-balance break-words">
          {text}
        </p>
      ))}
      {layout.replics.map((text, i) => (
        <p key={i} className="max-w-5xl text-3xl text-haze italic">
          {text}
        </p>
      ))}
      {layout.visuals.map((item, i) => (
        <VisualBlock key={`${item.url}-${i}`} item={item} soundOn={soundOn} />
      ))}
      {layout.audios.map((item, i) => (
        <AudioBlock key={`${item.url}-${i}`} item={item} soundOn={soundOn} visible />
      ))}
      {layout.backgroundAudios.map((item, i) => (
        <AudioBlock key={`${item.url}-${i}`} item={item} soundOn={soundOn} visible={false} />
      ))}
    </div>
  );
}

/** Кнопка «Включить звук»: одно нажатие разблокирует звук на всю сессию. */
export function SoundButton({ onEnable }: { onEnable: () => void }) {
  return (
    <button
      type="button"
      autoFocus
      onClick={onEnable}
      className="absolute top-6 right-6 z-30 flex items-center gap-3 rounded-2xl bg-paper px-6 py-4 text-2xl font-bold text-ink focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-paper"
    >
      <Volume2 className="size-8" aria-hidden="true" />
      Включить звук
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
}

/** Экран вопроса: раскрывается из ячейки табло (shared layout), на reveal показывает ответ. */
export function QuestionStage(props: QuestionStageProps) {
  const reduced = useReducedMotion();
  const { answers } = props;
  const needsSound = layoutContent(props.content).hasSound || layoutContent(props.answerContent ?? []).hasSound;
  return (
    <motion.section
      layoutId={reduced ? undefined : props.layoutId}
      transition={{ duration: 0.3 }}
      className="relative m-6 flex min-h-0 flex-1 flex-col gap-6 overflow-hidden rounded-3xl bg-stage p-10"
    >
      <header className="flex items-baseline justify-between gap-6">
        <h1 className="text-4xl font-bold text-haze">{props.themeName}</h1>
        <p className="text-6xl font-black tabular-nums">{props.price}</p>
      </header>

      {!answers && <Content items={props.content} soundOn={props.soundOn} />}

      {answers && (
        <motion.div
          initial={reduced ? false : { opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.25 }}
          className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 text-center"
        >
          <p className="text-3xl text-haze">Правильный ответ</p>
          {answers.map((answer, i) => (
            <p key={i} className="max-w-6xl text-7xl leading-tight font-black text-balance break-words">
              {answer}
            </p>
          ))}
          {props.answerContent && props.answerContent.length > 0 && <Content items={props.answerContent} soundOn={props.soundOn} />}
        </motion.div>
      )}

      {props.children}
      {needsSound && !props.soundOn && <SoundButton onEnable={props.onEnableSound} />}
    </motion.section>
  );
}
