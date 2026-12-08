import { Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AudioItem as Audio, VisualItem as Visual } from './layout.ts';

function Failed({ children }: { children: string }) {
  return (
    <p role="status" className="rounded-2xl bg-ink px-6 py-4 text-2xl text-haze">
      {children}
    </p>
  );
}

/**
 * Звук разблокирован одним действием пользователя. До него элемент заглушён (`muted` + autoplay
 * разрешены браузером), после — включается звук и запускается воспроизведение.
 */
function useSound(soundOn: boolean) {
  const ref = useRef<HTMLMediaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.muted = !soundOn;
    if (soundOn) void el.play().catch(() => undefined);
  }, [soundOn]);
  return ref;
}

export function VisualBlock({ item, soundOn }: { item: Visual; soundOn: boolean }) {
  const [failed, setFailed] = useState(false);
  const videoRef = useSound(soundOn);
  if (failed) return <Failed>{item.kind === 'image' ? 'Не удалось загрузить изображение' : 'Не удалось загрузить видео'}</Failed>;
  if (item.kind === 'image') {
    return <img src={item.url} alt="" onError={() => setFailed(true)} className="min-h-0 max-h-full max-w-full flex-1 object-contain" />;
  }
  return (
    <video
      ref={videoRef as React.RefObject<HTMLVideoElement>}
      src={item.url}
      autoPlay
      muted
      playsInline
      controls={false}
      onError={() => setFailed(true)}
      className="min-h-0 max-h-full max-w-full flex-1 object-contain"
    />
  );
}

/** Аудио: с видимым блоком или фоном (без блока). Ошибка загрузки не ломает экран. */
export function AudioBlock({ item, soundOn, visible }: { item: Audio; soundOn: boolean; visible: boolean }) {
  const [failed, setFailed] = useState(false);
  const ref = useSound(soundOn);
  if (failed) return visible ? <Failed>Не удалось загрузить звук</Failed> : null;
  return (
    <>
      <audio ref={ref as React.RefObject<HTMLAudioElement>} src={item.url} autoPlay muted onError={() => setFailed(true)} />
      {visible && (
        <p className="flex items-center gap-4 rounded-2xl bg-ink px-8 py-5 text-3xl text-haze">
          <Volume2 className="size-10" aria-hidden="true" />
          {soundOn ? 'Звучит аудио' : 'Аудио: включите звук'}
        </p>
      )}
    </>
  );
}
