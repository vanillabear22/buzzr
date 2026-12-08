import { Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ScreenContentItem } from '../../../shared/game/index.ts';

type MediaItem = Exclude<ScreenContentItem, { kind: 'text' }>;

interface MediaProps {
  item: MediaItem;
  waiting: boolean;
  onComplete: () => void;
}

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

export function ImageBlock({ item, waiting, onComplete }: MediaProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const durationSec = item.durationSec || 5;

  useEffect(() => {
    if (!waiting || !loaded) return;
    const timer = window.setTimeout(onComplete, durationSec * 1000);
    return () => window.clearTimeout(timer);
  }, [waiting, loaded, durationSec, onComplete]);

  if (failed) return <Failed>Не удалось загрузить изображение</Failed>;
  return (
    <>
      <img
        src={item.url}
        alt=""
        onLoad={() => setLoaded(true)}
        onError={() => {
          setFailed(true);
          if (waiting) onComplete();
        }}
        className="max-h-[55vh] w-full object-contain"
      />
      {waiting && !loaded && <MediaButton onClick={onComplete}>Пропустить изображение</MediaButton>}
    </>
  );
}

export function PlaybackBlock({
  item,
  soundOn,
  waiting,
  onComplete,
  showAudioLabel = true,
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
    if (isVideo) return <Failed>Не удалось загрузить видео</Failed>;
    return showLabel ? <Failed>Не удалось загрузить звук</Failed> : null;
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
        <video ref={video} src={item.url} playsInline preload="auto" {...events} className="max-h-[55vh] w-full object-contain" />
      ) : (
        <audio ref={audio} src={item.url} preload="auto" {...events} />
      )}
      {showLabel && (
        <p className="flex items-center gap-4 rounded-2xl bg-ink px-8 py-5 text-3xl text-haze">
          <Volume2 className="size-10" aria-hidden="true" />
          {soundOn ? 'Аудио' : 'Аудио: включите звук'}
        </p>
      )}
      {(needsPlay || waiting) && (
        <div className="flex flex-wrap justify-center gap-3">
          {needsPlay && <MediaButton onClick={play}>{isVideo ? 'Воспроизвести видео' : 'Воспроизвести аудио'}</MediaButton>}
          {waiting && <MediaButton onClick={skip}>{isVideo ? 'Пропустить видео' : 'Пропустить аудио'}</MediaButton>}
        </div>
      )}
    </>
  );
}
