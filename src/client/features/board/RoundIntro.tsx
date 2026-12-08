import { motion, useReducedMotion } from 'motion/react';

/** Заставка раунда: крупное название. */
export function RoundIntro({ name, index }: { name: string; index: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.section
      initial={reduced ? false : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col items-center gap-6 text-center"
    >
      <p className="text-4xl text-haze">Раунд {index + 1}</p>
      <h1 className="max-w-6xl text-8xl leading-tight font-black text-balance">{name}</h1>
    </motion.section>
  );
}
