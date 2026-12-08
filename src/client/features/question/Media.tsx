import { m } from '@/i18n';
import { Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MediaItem } from './media-item.ts';

interface MediaProps {
  item: MediaItem;
  waiting: boolean;
  onComplete: () => void;
  /** Медиа занимает всё оставшееся место по высоте и не обрезается. */
  fit?: boolean;
}

/** Обёртка, которая растягивает медиа на свободную высоту колонки. */
function FitFrame({ fit, children }: { fit: boolean; children: React.ReactNode }) {
  if (!fit) return children;
  return <div className="relative min-h-[20vh] w-full flex-1">{children}</div>;
}

const mediaClass = (fit: boolean) => (fit ? 'absolute inset-0 size-full object-contain' : 'max-h-[55vh] w-full object-contain');

function Failed({ children }: { children: string }) {
  return (
    <p role="status" className="rounded-2xl bg-ink px-6 py-4 text-2xl text-haze">
      {children}
    </p>
  );
}

function MediaButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="rounded-xl border border-haze bg-ink px-4 py-2 text-xl text-paper focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-paper"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function ImageBlock({ item, waiting, onComplete, fit = false }: MediaProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const durationSec = item.durationSec || 5;

  useEffect(() => {
    if (!waiting || !loaded) return;
    const timer = window.setTimeout(onComplete, durationSec * 1000);
    return () => window.clearTimeout(timer);
  }, [waiting, loaded, durationSec, onComplete]);

  if (failed) return <Failed>{m.game_media_image_failed()}</Failed>;
  return (
    <>
      <FitFrame fit={fit}>
        <img
          src={item.url}
          alt=""
          onLoad={() => setLoaded(true)}
          onError={() => {
            setFailed(true);
            if (waiting) onComplete();
          }}
          className={mediaClass(fit)}
        />
      </FitFrame>
      {waiting && !loaded && <MediaButton onClick={onComplete}>{m.game_media_skip_image()}</MediaButton>}
    </>
  );
}

export function PlaybackBlock({
  item,
  soundOn,
  waiting,
  onComplete,
  showAudioLabel = true,
  fit = false,
}: MediaProps & { soundOn: boolean; showAudioLabel?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [needsPlay, setNeedsPlay] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const isVideo = item.kind === 'video';
  const showLabel = !isVideo && item.placement === 'screen' && showAudioLabel;

  useEffect(() => {
    const element = video.current ?? audio.current;
    if (!element || !soundOn) return;
    let active = true;
    void element.play().catch(() => {
      if (active && element.paused) setNeedsPlay(true);
    });
    return () => {
      active = false;
      element.pause();
    };
  }, [soundOn]);

  if (failed) {
    if (isVideo) return <Failed>{m.game_media_video_failed()}</Failed>;
    return showLabel ? <Failed>{m.game_media_audio_failed()}</Failed> : null;
  }
  if (skipped) return null;

  const complete = () => {
    if (waiting) onComplete();
  };
  const events = {
    onPlaying: () => setNeedsPlay(false),
    onEnded: complete,
    onError: () => {
      setFailed(true);
      complete();
    },
    onTimeUpdate: ({ currentTarget }: React.SyntheticEvent<HTMLMediaElement>) => {
      if (item.durationSec && currentTarget.currentTime >= item.durationSec) {
        currentTarget.pause();
        complete();
      }
    },
  };

  function play() {
    const element = video.current ?? audio.current;
    if (element) void element.play().catch(() => undefined);
  }

  function skip() {
    (video.current ?? audio.current)?.pause();
    setSkipped(true);
    complete();
  }

  return (
    <>
      {isVideo ? (
        <FitFrame fit={fit}>
          <video ref={video} src={item.url} playsInline preload="auto" {...events} className={mediaClass(fit)} />
        </FitFrame>
      ) : (
        <audio ref={audio} src={item.url} preload="auto" {...events} />
      )}
      {showLabel && (
        <p className="flex items-center gap-4 rounded-2xl bg-ink px-8 py-5 text-3xl text-haze">
          <Volume2 className="size-10" aria-hidden="true" />
          {soundOn ? m.game_media_audio() : m.game_media_audio_enable()}
        </p>
      )}
      {(needsPlay || waiting) && (
        <div className="flex flex-wrap justify-center gap-3">
          {needsPlay && <MediaButton onClick={play}>{isVideo ? m.game_media_play_video() : m.game_media_play_audio()}</MediaButton>}
          {waiting && <MediaButton onClick={skip}>{isVideo ? m.game_media_skip_video() : m.game_media_skip_audio()}</MediaButton>}
        </div>
      )}
    </>
  );
}
