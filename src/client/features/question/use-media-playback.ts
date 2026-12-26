import { useCallback, useEffect, useRef, useState } from 'react';
import type { MediaCommand, MediaStatus } from '../../../shared/protocol/index.ts';
import { call, socket } from '@/lib/socket';
import { useGameStore } from '@/lib/store';
import { autoPauseAction } from './media-autopause.ts';

type ClipCommand = Exclude<MediaCommand, { type: 'enableSound' }>;

interface Clip {
  context: string;
  index: number;
  play: () => Promise<boolean>;
  handle: (command: ClipCommand) => void;
  isPlaying: () => boolean;
}

/** `step` — шаг текущего вопроса (`null` вне вопроса): по нему медиа встаёт на автопаузу на время ответа. */
export function useScreenPlayback(context: string | null, step: string | null = null) {
  const [soundOn, setSoundOn] = useState(false);
  const enabled = useRef(false);
  const pendingContext = useRef<string | null>(null);
  const clips = useRef(new Set<Clip>());
  const autoPaused = useRef(new Set<Clip>());
  const previousStep = useRef(step);

  useEffect(() => {
    const action = autoPauseAction(previousStep.current, step);
    previousStep.current = step;
    if (action === 'pause') {
      for (const clip of clips.current) {
        if (clip.context !== context || !clip.isPlaying()) continue;
        clip.handle({ type: 'pause', context: clip.context, index: clip.index });
        autoPaused.current.add(clip);
      }
    } else if (action === 'resume') {
      for (const clip of autoPaused.current) if (clips.current.has(clip)) void clip.play();
      autoPaused.current.clear();
    }
  }, [context, step]);

  const rememberSound = useCallback(() => {
    pendingContext.current = null;
    enabled.current = true;
    setSoundOn(true);
  }, []);

  const tryEnableSound = useCallback((clip: Clip) => {
    void clip.play().then(played => {
      if (played && clips.current.has(clip) && useGameStore.getState().screen?.mediaContext === clip.context) {
        rememberSound();
      }
    });
  }, [rememberSound]);

  const register = useCallback((clip: Clip) => {
    const activeClips = clips.current;
    activeClips.add(clip);
    if (enabled.current) void clip.play();
    else if (pendingContext.current === clip.context) tryEnableSound(clip);
    return () => { activeClips.delete(clip); };
  }, [tryEnableSound]);

  function enableSound() {
    rememberSound();
    // В Safari попытка проигрывания должна произойти прямо в обработчике клика.
    for (const clip of clips.current) {
      if (clip.context === context) void clip.play();
    }
  }

  useEffect(() => {
    function receive(command: MediaCommand) {
      if (useGameStore.getState().screen?.mediaContext !== command.context) return;
      const currentClips = Array.from(clips.current).filter(clip => clip.context === command.context);
      if (command.type !== 'enableSound') {
        const clip = currentClips.find(item => item.index === command.index);
        // команда ведущего важнее автопаузы: после неё экран сам клип не продолжает
        if (clip) autoPaused.current.delete(clip);
        clip?.handle(command);
        return;
      }
      pendingContext.current = command.context;
      for (const clip of currentClips) tryEnableSound(clip);
    }
    socket.on('screen:mediaCommand', receive);
    return () => { socket.off('screen:mediaCommand', receive); };
  }, [tryEnableSound]);

  useEffect(() => () => {
    if (pendingContext.current === context) pendingContext.current = null;
  }, [context]);

  /** Вопрос показан до конца: с этого момента сервер начинает отсчёт. */
  const reportShown = useCallback(() => {
    if (context) void call('screen:questionShown', { context }).catch(() => undefined);
  }, [context]);

  return { context, soundOn, enableSound, register, reportShown };
}

export type ScreenPlayback = ReturnType<typeof useScreenPlayback>;

const REPORT_INTERVAL_MS = 1_000;
const playbackEvents = ['loadedmetadata', 'durationchange', 'pause', 'seeked', 'volumechange', 'ended', 'error'] as const;

export function useMediaPlayback(
  { context, register }: ScreenPlayback,
  index: number,
  durationSec: number | undefined,
  available: boolean,
) {
  const media = useRef<HTMLMediaElement | null>(null);
  const playCurrent = useRef<Clip['play'] | null>(null);
  const [needsPlay, setNeedsPlay] = useState(false);
  const mediaRef = useCallback((element: HTMLMediaElement | null) => { media.current = element; }, []);

  useEffect(() => {
    const element = media.current;
    if (!element || !context || !available) return;
    const currentContext = context;
    const target = element;
    const limit = durationSec || Infinity;
    let active = true;
    let attempt = 0;
    let blocked = false;
    let playing = false;

    function reachedLimit() {
      return target.currentTime >= limit;
    }

    function playbackState(): MediaStatus['state'] {
      if (target.error) return 'unavailable';
      if (blocked) return 'blocked';
      if (target.ended || reachedLimit()) return 'ended';
      return playing && !target.paused ? 'playing' : 'paused';
    }

    function playbackDuration() {
      return Math.min(Number.isNaN(target.duration) ? Infinity : target.duration, limit);
    }

    function sendStatus(state = playbackState()) {
      if (!socket.connected) return;
      const duration = playbackDuration();
      void call('screen:mediaStatus', {
        context: currentContext,
        index,
        state,
        duration: Number.isFinite(duration) ? duration : null,
        position: Math.min(target.currentTime, duration),
        volume: target.volume,
      }).catch(() => undefined);
    }

    async function play(): Promise<boolean> {
      const current = ++attempt;
      if (target.ended || reachedLimit()) target.currentTime = 0;
      try {
        await target.play();
        return active && current === attempt && !target.paused;
      } catch (error) {
        if (active && current === attempt && target.paused && error instanceof DOMException && error.name === 'NotAllowedError') {
          blocked = true;
          setNeedsPlay(true);
          sendStatus();
        }
        return false;
      }
    }

    function handle(command: ClipCommand) {
      switch (command.type) {
        case 'restart':
          target.currentTime = 0;
          void play();
          break;
        case 'play':
          void play();
          break;
        case 'pause':
          attempt++;
          target.pause();
          break;
        case 'seek':
          target.currentTime = Math.min(command.position, playbackDuration());
          break;
        case 'volume':
          target.volume = command.volume;
          break;
      }
      sendStatus();
    }

    function onMediaEvent(event?: Event) {
      if (event?.type === 'pause') playing = false;
      sendStatus();
    }

    function onPlaying() {
      blocked = false;
      playing = true;
      setNeedsPlay(false);
      sendStatus();
    }

    for (const event of playbackEvents) target.addEventListener(event, onMediaEvent);
    target.addEventListener('playing', onPlaying);
    playCurrent.current = play;
    const unregister = register({ context: currentContext, index, play, handle, isPlaying: () => playing && !target.paused });
    const heartbeat = window.setInterval(onMediaEvent, REPORT_INTERVAL_MS);
    sendStatus();

    return () => {
      active = false;
      unregister();
      window.clearInterval(heartbeat);
      for (const event of playbackEvents) target.removeEventListener(event, onMediaEvent);
      target.removeEventListener('playing', onPlaying);
      playCurrent.current = null;
      target.pause();
      sendStatus('unavailable');
    };
  }, [available, context, durationSec, index, register]);

  return {
    mediaRef,
    needsPlay,
    play: () => { void playCurrent.current?.(); },
  };
}
