import { m } from '@/i18n';
import { motion, useReducedMotion } from 'motion/react';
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
      className="flex w-full flex-col items-center gap-7 text-center lg:gap-14"
    >
      {overline && (
        <p className="font-title text-xl font-medium tracking-[0.14em] text-haze uppercase lg:text-[32px] lg:tracking-[0.1em]">{overline}</p>
      )}
      <h1 className="max-w-full font-title text-[clamp(3rem,8.75vw,10.5rem)] leading-none font-bold text-balance wrap-anywhere">
        {roundTitle(name, index)}
      </h1>
      {themes.length > 0 && (
        <ul aria-label={m.game_round_themes_aria()} className="flex max-w-[1000px] flex-wrap justify-center gap-2.5 lg:max-w-[1500px] lg:gap-4">
          {themes.map((theme, i) => (
            <li key={i} className="rounded-full bg-stage px-[22px] py-2.5 text-[22px] font-medium wrap-anywhere lg:px-9 lg:py-[18px] lg:text-[32px]">
              {theme}
            </li>
          ))}
        </ul>
      )}
    </motion.section>
  );
}
