import { Check, X } from 'lucide-react';
import { useState } from 'react';
import type { AnswerResultView, OptionView, PlayerPublic } from '../../../shared/game/index.ts';
import { m } from '@/i18n';
import { cn } from '@/lib/utils';
import { PlayerAvatar } from '@/ui/player-avatar';
import { ImageBlock } from './Media.tsx';

/** Пауза, чтобы прочитать вопрос, и шаг между вариантами. */
const FIRST_DELAY_MS = 600;
const NEXT_DELAY_MS = 250;

const noop = () => undefined;

/** Варианты ответа на общем экране; кегль задаёт `FitBox` вокруг, поэтому он общий с вопросом. */
export function Options({ options, results, stagger, players = [] }: {
  options: readonly OptionView[];
  results: readonly Pick<AnswerResultView, 'playerId' | 'correct' | 'answer'>[];
  /** Групповой вопрос: у варианта — аватары тех, кто его выбрал. */
  players?: readonly PlayerPublic[] | undefined;
  /** Появляются по одному; иначе видны сразу. */
  stagger: boolean;
}) {
  const [aspects, setAspects] = useState<Readonly<Record<number, number>>>({});
  const images = options.some(({ item }) => item.kind === 'image');
  // постеры выше в один ряд, широкие кадры — в два
  const portrait = options.every(({ item }, index) => item.kind !== 'image' || (aspects[index] ?? 1) < 1);
  const columns = !images ? 2 : options.length <= 3 || portrait ? options.length : Math.ceil(options.length / 2);
  return (
    <ul
      aria-label={m.game_options()}
      // min-content: длинное слово расширит сетку, и FitBox уменьшит кегль
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(${images ? 0 : 'min-content'}, 1fr))` }}
      className={cn('grid w-full gap-[0.4em]', images ? 'min-h-[45%] flex-1 auto-rows-[minmax(0,1fr)] in-data-tight:min-h-[30%]' : 'shrink-0 auto-rows-fr')}
    >
      {options.map(({ label, item, correct }, index) => {
        const chosen = results.find((result) => result.answer === label);
        const right = correct || chosen?.correct;
        const wrong = !right && chosen !== undefined;
        const Icon = right ? Check : X;
        const chosenBy = players.filter(({ id }) => results.some((result) => result.playerId === id && result.answer === label));
        return (
          <li
            key={label}
            style={stagger ? { animationDelay: `${FIRST_DELAY_MS + index * NEXT_DELAY_MS}ms` } : undefined}
            className={cn(
              'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-[0.5em] rounded-[calc(var(--u)*20)] bg-muted px-[0.6em] py-[0.35em] text-left leading-[1.2] font-medium',
              stagger && 'animate-in fill-mode-backwards fade-in zoom-in-95 duration-300',
              right && 'ring-[calc(var(--u)*6)] ring-emerald-400 ring-inset',
              wrong && 'text-haze',
              images && chosenBy.length > 0 && 'grid-rows-[minmax(0,1fr)_auto]',
            )}
          >
            <span className={cn('font-title font-bold', !right && 'text-haze')}>{label}</span>
            {item.kind === 'text' ? <span className={cn('min-w-min', wrong && 'line-through')}>{item.text}</span> : (
              <div className={cn('grid h-full min-h-0', wrong && 'opacity-40')}>
                <ImageBlock
                  item={{ ...item, index }}
                  waiting={false}
                  onComplete={noop}
                  onAspect={(_, aspect) => setAspects((previous) => ({ ...previous, [index]: aspect }))}
                />
              </div>
            )}
            {(right || wrong) && (
              <Icon role="img" aria-label={right ? m.game_correct_sr() : m.game_wrong_sr()} strokeWidth={3}
                className={cn('size-[1em]', right ? 'text-emerald-400' : 'text-destructive')} />
            )}
            {chosenBy.length > 0 && (
              <span className={cn('flex', images ? 'col-span-full justify-center' : 'col-start-2 col-end-4')}>
                <span className="sr-only">{chosenBy.map(({ name }) => name).join(', ')}</span>
                {chosenBy.map(({ id, name, color }) => <PlayerAvatar key={id} name={name} color={color} className="mr-[0.15em] size-[2em] text-[0.55em]" />)}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
