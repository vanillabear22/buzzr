import { z } from 'zod';

export const MediaContext = z.string().min(1).max(256);
const MediaTarget = {
  context: MediaContext,
  index: z.int().nonnegative(),
};
const Position = z.number().nonnegative();
const Volume = z.number().min(0).max(1);

export const MediaCommand = z.discriminatedUnion('type', [
  z.object({ type: z.literal('enableSound'), context: MediaContext }),
  z.object({ type: z.literal('play'), ...MediaTarget }),
  z.object({ type: z.literal('pause'), ...MediaTarget }),
  z.object({ type: z.literal('restart'), ...MediaTarget }),
  z.object({ type: z.literal('seek'), ...MediaTarget, position: Position }),
  z.object({ type: z.literal('volume'), ...MediaTarget, volume: Volume }),
]);
export type MediaCommand = z.infer<typeof MediaCommand>;

export const MediaStatus = z.object({
  ...MediaTarget,
  position: Position,
  duration: Position.nullable(),
  volume: Volume,
  state: z.enum(['paused', 'playing', 'ended', 'blocked', 'unavailable']),
});
export type MediaStatus = z.infer<typeof MediaStatus>;
