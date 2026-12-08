import { m } from '@/i18n';
import { motion, useReducedMotion } from 'motion/react';
import { roundOverline, roundTitle } from '@/lib/format';

/** Заставка раунда: надзаголовок, крупное название и темы раунда. */
export function RoundIntro({ name, index, themes }: { name: string; index: number; themes: readonly string[] }) {
  const reduced = useReducedMotion();
  const overline = roundOverline(name, index);
  return (
    <motion.section
      initial={reduced ? false : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      className="flex w-full max-w-7xl flex-col items-center gap-6 text-center"
    >
      {overline && <p className="text-3xl text-haze lg:text-4xl">{overline}</p>}
      <h1 className="max-w-6xl font-title text-[clamp(2.25rem,6vw,6.5rem)] leading-tight font-black text-balance wrap-anywhere">
        {roundTitle(name, index)}
      </h1>
      {themes.length > 0 && (
        <ul aria-label={m.game_round_themes_aria()} className="mt-2 grid w-full grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
          {themes.map((theme, i) => (
            <li
              key={i}
              className="flex items-center justify-center rounded-2xl bg-stage px-4 py-3 font-title text-[clamp(1rem,1.9vw,2.25rem)] leading-tight font-semibold text-balance wrap-anywhere"
            >
              <span className="line-clamp-2" title={theme}>{theme}</span>
            </li>
          ))}
        </ul>
      )}
    </motion.section>
  );
}
