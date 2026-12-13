import { m } from '@/i18n';
import { Pause, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MediaItem } from './media-item.ts';
import { useMediaPlayback, type ScreenPlayback } from './use-media-playback.ts';

interface MediaProps {
  item: MediaItem;
  waiting: boolean;
  onComplete: () => void;
  /** В режиме center медиа сжимается рядом с текстом и сохраняет свои пропорции. */
  fit?: boolean | 'center';
}

function FitFrame({ fit, children }: { fit: MediaProps['fit']; children: React.ReactNode }) {
  if (!fit) return children;
  const frameClass = fit === 'center'
    ? 'relative grid min-h-12 w-full grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center'
    : 'relative min-h-[20vh] w-full flex-1';
  return <div className={frameClass}>{children}</div>;
}

function time(seconds: number): string {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Позиция клипа для полосы прогресса; длительность ограничена `durationSec` из пакета. */
interface Clock {
  position: number;
  duration: number;
  paused: boolean;
}

function readClock(media: HTMLMediaElement, limit: number | undefined): Clock {
  const duration = Math.min(Number.isFinite(media.duration) ? media.duration : 0, limit || Infinity);
  return { position: Math.min(media.currentTime, duration), duration, paused: media.paused };
}

function mediaClass(fit: MediaProps['fit']): string {
  if (fit === 'center') return 'max-h-full max-w-full object-contain';
  return fit ? 'absolute inset-0 size-full object-contain' : 'max-h-[55vh] w-full object-contain';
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
  media,
  waiting,
  onComplete,
  showAudioLabel = true,
  fit = false,
}: MediaProps & { item: MediaItem & { index: number }; media: ScreenPlayback; showAudioLabel?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const isVideo = item.kind === 'video';
  const showLabel = !isVideo && item.placement === 'screen' && showAudioLabel;
  const [clock, setClock] = useState<Clock>({ position: 0, duration: 0, paused: true });
  const { mediaRef, needsPlay, play, pause } = useMediaPlayback(media, item.index, item.durationSec, !failed && !skipped);

  if (failed) {
    if (isVideo) return <Failed>{m.game_media_video_failed()}</Failed>;
    return showLabel ? <Failed>{m.game_media_audio_failed()}</Failed> : null;
  }
  if (skipped) return null;

  const sync = ({ currentTarget }: React.SyntheticEvent<HTMLMediaElement>) => setClock(readClock(currentTarget, item.durationSec));
  const progress = clock.duration > 0 ? (clock.position / clock.duration) * 100 : 0;

  const complete = () => {
    if (waiting) onComplete();
  };
  const events = {
    onEnded: complete,
    onError: () => {
      setFailed(true);
      complete();
    },
    onTimeUpdate: (event: React.SyntheticEvent<HTMLMediaElement>) => {
      sync(event);
      const { currentTarget } = event;
      if (item.durationSec && currentTarget.currentTime >= item.durationSec) {
        currentTarget.pause();
        complete();
      }
    },
    onLoadedMetadata: sync,
    onPlay: sync,
    onPause: sync,
    onSeeked: sync,
  };

  function skip() {
    pause();
    setSkipped(true);
    complete();
  }

  // Звук заблокирован браузером: кнопка в углу карточки (макет TV-SoundBlocked) вместо пилюли аудио.
  const corner = needsPlay ? (
    <button
      type="button"
      onClick={play}
      className="absolute top-7 right-7 z-20 inline-flex h-12 items-center gap-2.5 rounded-full bg-primary px-5 text-[17px] font-semibold text-ink focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-paper"
    >
      <VolumeX className="size-5" aria-hidden="true" />
      {isVideo ? m.game_media_play_video() : m.game_media_play_audio()}
    </button>
  ) : showLabel && (
    // shortcut: несколько видимых аудио сразу лягут друг на друга; в пакетах такого не встречали
    <div
      role="img"
      aria-label={m.game_media_audio_playing({ position: time(clock.position), duration: time(clock.duration) })}
      className="absolute top-7 right-7 z-20 flex items-center gap-3.5 rounded-full bg-muted px-[18px] py-2"
    >
      <span className="flex h-8 items-center gap-1">
        {[14, 26, 18, 32, 12, 22].map((height, i) => (
          <span key={i} className="w-1.5 rounded-[3px] bg-primary" style={{ height }} />
        ))}
      </span>
      <span className="h-1 w-[140px] overflow-hidden rounded-full bg-paper/16">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
      </span>
      <span className="font-mono text-[15px] text-haze tabular-nums">
        {time(clock.position)} / {time(clock.duration)}
      </span>
    </div>
  );

  return (
    <>
      {isVideo ? (
        <FitFrame fit={fit}>
          <video ref={mediaRef} src={item.url} playsInline preload="auto" {...events} className={mediaClass(fit)} />
          {/* Пауза после начала: ведущий или автопауза на время ответа (макет TV-Answering-Media). */}
          {clock.paused && clock.position > 0 && clock.position < clock.duration && (
            <span className="absolute top-[30px] left-7 inline-flex items-center gap-2 rounded-full bg-ink/80 px-3.5 py-1.5 text-[15px] font-semibold text-paper">
              <Pause className="size-3.5" aria-hidden="true" />
              {m.game_media_paused()}
            </span>
          )}
          <div aria-hidden="true" className="absolute inset-x-7 bottom-[22px] h-1 rounded-full bg-paper/18">
            <div className="h-full rounded-full bg-paper" style={{ width: `${progress}%` }} />
          </div>
        </FitFrame>
      ) : (
        <audio ref={mediaRef} src={item.url} preload="auto" {...events} />
      )}
      {corner}
      {waiting && (
        <div className="flex flex-wrap justify-center gap-3">
          <MediaButton onClick={skip}>{isVideo ? m.game_media_skip_video() : m.game_media_skip_audio()}</MediaButton>
        </div>
      )}
    </>
  );
}
