import { m } from '@/i18n';
import { formatSeconds } from '@/lib/clock';
import { Pause, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { MediaItem } from './layout.ts';
import { useMediaPlayback, type ScreenPlayback } from './use-media-playback.ts';

interface MediaProps {
  item: MediaItem;
  waiting: boolean;
  onComplete: () => void;
  /** Отношение сторон, когда оно станет известно. */
  onAspect?: (index: number, aspect: number) => void;
}

/** Кадр занимает всю свою ячейку, медиа вписывается в него с сохранением пропорций. */
function FitFrame({ children }: { children: React.ReactNode }) {
  return <div className="relative min-h-0 min-w-0">{children}</div>;
}

const mediaClass = 'absolute inset-0 size-full object-contain';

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

function Failed({ children }: { children: string }) {
  return (
    <p role="status" className="self-center justify-self-center rounded-2xl bg-ink px-6 py-4 text-[length:calc(var(--u)*24)] text-haze">
      {children}
    </p>
  );
}

const EQUALIZER_BARS = [35, 60, 45, 80, 55, 100, 70, 90, 50, 75, 40, 65, 30];

/** Звук без картинки: столбики двигаются, пока клип играет, и замирают на паузе. */
function Equalizer({ playing, label }: { playing: boolean; label: string }) {
  return (
    <div role="img" aria-label={label} className="flex aspect-[5/2] h-[45%] min-h-[25%] items-center gap-[2.5%]">
      {EQUALIZER_BARS.map((height, i) => (
        <span
          key={i}
          className="equalizer-bar flex-1 rounded-full bg-primary"
          style={{
            height: `${height}%`,
            animationDuration: `${600 + ((i * 170) % 500)}ms`,
            animationDelay: `-${i * 230}ms`,
            animationPlayState: playing ? 'running' : 'paused',
          }}
        />
      ))}
    </div>
  );
}

export function ImageBlock({ item, waiting, onComplete, onAspect }: MediaProps & { item: MediaItem & { index: number } }) {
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
    <FitFrame>
      <img
        src={item.url}
        alt=""
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
          setLoaded(true);
          if (naturalHeight > 0) onAspect?.(item.index, naturalWidth / naturalHeight);
        }}
        onError={() => {
          setFailed(true);
          if (waiting) onComplete();
        }}
        className={mediaClass}
      />
    </FitFrame>
  );
}

export function PlaybackBlock({
  item,
  media,
  waiting,
  onComplete,
  onAspect,
  showAudioLabel = true,
  equalizer = false,
}: MediaProps & {
  item: MediaItem & { index: number };
  media: ScreenPlayback;
  showAudioLabel?: boolean;
  /** Эквалайзер вместо пилюли аудио. */
  equalizer?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const isVideo = item.kind === 'video';
  const showLabel = !isVideo && item.placement === 'screen' && showAudioLabel;
  const [clock, setClock] = useState<Clock>({ position: 0, duration: 0, paused: true });
  const { mediaRef, needsPlay, play } = useMediaPlayback(media, item.index, item.durationSec, !failed);

  if (failed) {
    if (isVideo) return <Failed>{m.game_media_video_failed()}</Failed>;
    return showLabel || equalizer ? <Failed>{m.game_media_audio_failed()}</Failed> : null;
  }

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
      // Перемотка в конец на паузе не даёт `ended`, поэтому конец клипа проверяем и здесь.
      if (currentTarget.currentTime >= (item.durationSec || currentTarget.duration)) {
        currentTarget.pause();
        complete();
      }
    },
    onLoadedMetadata: (event: React.SyntheticEvent<HTMLMediaElement>) => {
      sync(event);
      const { currentTarget } = event;
      if (currentTarget instanceof HTMLVideoElement && currentTarget.videoHeight > 0) {
        onAspect?.(item.index, currentTarget.videoWidth / currentTarget.videoHeight);
      }
    },
    onPlay: sync,
    onPause: sync,
    onSeeked: sync,
  };

  const audioLabel = m.game_media_audio_playing({ position: formatSeconds(clock.position), duration: formatSeconds(clock.duration) });

  // Звук заблокирован браузером: кнопка в углу карточки (макет TV-SoundBlocked) вместо пилюли аудио.
  const corner = needsPlay ? (
    <button
      type="button"
      onClick={play}
      className="absolute top-7 right-7 z-20 inline-flex h-12 items-center gap-2.5 rounded-full bg-primary px-5 text-[length:calc(var(--u)*17)] font-semibold text-ink focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-paper"
    >
      <VolumeX className="size-5" aria-hidden="true" />
      {isVideo ? m.game_media_play_video() : m.game_media_play_audio()}
    </button>
  ) : showLabel && !equalizer && (
    // shortcut: несколько видимых аудио сразу лягут друг на друга; в пакетах такого не встречали
    <div
      role="img"
      aria-label={audioLabel}
      className="absolute top-7 right-7 z-20 flex items-center gap-3.5 rounded-full bg-muted px-[calc(var(--u)*18)] py-2"
    >
      <span className="flex h-8 items-center gap-1">
        {[44, 81, 56, 100, 38, 69].map((height, i) => (
          <span key={i} className="w-1.5 rounded-[calc(var(--u)*3)] bg-primary" style={{ height: `${height}%` }} />
        ))}
      </span>
      <span className="h-1 w-35 overflow-hidden rounded-full bg-paper/16">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
      </span>
      <span className="font-mono text-[length:calc(var(--u)*15)] text-haze tabular-nums">
        {formatSeconds(clock.position)} / {formatSeconds(clock.duration)}
      </span>
    </div>
  );

  return (
    <>
      {isVideo ? (
        <FitFrame>
          <video ref={mediaRef} src={item.url} playsInline preload="auto" {...events} className={mediaClass} />
          {/* Пауза после начала: ведущий или автопауза на время ответа (макет TV-Answering-Media). */}
          {clock.paused && clock.position > 0 && clock.position < clock.duration && (
            <span className="absolute top-7.5 left-7 inline-flex items-center gap-2 rounded-full bg-ink/80 px-3.5 py-1.5 text-[length:calc(var(--u)*15)] font-semibold text-paper">
              <Pause className="size-3.5" aria-hidden="true" />
              {m.game_media_paused()}
            </span>
          )}
        </FitFrame>
      ) : (
        <>
          <audio ref={mediaRef} src={item.url} preload="auto" {...events} />
          {equalizer && <Equalizer playing={!clock.paused} label={audioLabel} />}
        </>
      )}
      {corner}
    </>
  );
}
