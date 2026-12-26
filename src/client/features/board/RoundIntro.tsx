import { m } from '@/i18n';
import { motion, useReducedMotion } from 'motion/react';
import { FitBox } from '@/ui/fit-box';
import { roundOverline, roundTitle } from '@/lib/format';

/** Заставка раунда (Screen-Round, TV-Round): «РАУНД N», крупное название и темы плашками. */
export function RoundIntro({ name, index, themes }: { name: string; index: number; themes: readonly string[] }) {
  const reduced = useReducedMotion();
  const overline = roundOverline(name, index);
  return (
    <motion.section
      initial={reduced ? false : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      className="flex min-h-0 w-full flex-1"
    >
      <FitBox maxHeight={0.22} maxWidth={0.0875} className="flex-1 items-center gap-[0.35em] text-center">
        {overline && (
          <p className="font-title note-20 font-medium tracking-[0.1em] text-haze uppercase">{overline}</p>
        )}
        <h1 className="max-w-full font-title leading-none font-bold text-balance">
          {roundTitle(name, index)}
        </h1>
        {themes.length > 0 && (
          <ul aria-label={m.game_round_themes_aria()} className="flex max-w-full flex-wrap justify-center gap-[0.5em] note-22">
            {themes.map((theme, i) => (
              <li key={i} className="max-w-full rounded-[1.8em] bg-stage px-[1.1em] py-[0.55em] font-medium">
                {theme}
              </li>
            ))}
          </ul>
        )}
      </FitBox>
    </motion.section>
  );
}
