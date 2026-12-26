import { FileCode2, Film, ImageIcon, Volume2 } from 'lucide-react';
import { m } from '@/i18n';
import { cn } from '@/lib/utils';
import type { ScreenContentItem } from '../../../shared/game/index.ts';

const MEDIA = {
  image: { label: () => m.host_media_image(), Icon: ImageIcon },
  audio: { label: () => m.host_media_audio(), Icon: Volume2 },
  video: { label: () => m.host_media_video(), Icon: Film },
  html: { label: () => m.host_media_html(), Icon: FileCode2 },
} as const;

/** Контент вопроса для ведущего: текст и превью медиа (без звука). `frames` — какие кадры сейчас на экране: они обведены. */
export function ContentList({ items, frames = null }: { items: readonly ScreenContentItem[]; frames?: { start: number; end: number } | null }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{m.host_content_empty()}</p>;
  return (
    <div className="grid gap-2">
      <ul className="flex flex-wrap gap-2">
        {items.map((item, index) => (
          <li key={index} className={cn('max-w-full', item.kind !== 'image' && 'basis-full')}>
            {item.kind === 'text' ? (
              <>
                {item.placement === 'replic' && <p className="text-xs text-muted-foreground">{m.host_content_replic()}</p>}
                <p className={item.placement === 'replic' ? 'text-base italic' : 'text-[28px] leading-[1.4] font-medium'}>{item.text}</p>
              </>
            ) : item.url && item.kind !== 'html' ? (
              <MediaPreview kind={item.kind} placement={item.placement} url={item.url} onScreen={frames !== null && index >= frames.start && index < frames.end} />
            ) : (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                {(() => {
                  const { label, Icon } = MEDIA[item.kind];
                  return (
                    <>
                      <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
                      <span>{label()}</span>
                    </>
                  );
                })()}
                <span className="break-all font-mono text-xs text-muted-foreground">{item.src}</span>
                {item.placement === 'background' && <span className="text-xs text-muted-foreground">{m.host_content_background()}</span>}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MediaPreview({ kind, placement, url, onScreen }: { kind: 'image' | 'audio' | 'video'; placement: 'screen' | 'background'; url: string; onScreen: boolean }) {
  const { label, Icon } = MEDIA[kind];
  return (
    <figure className="flex flex-col gap-1.5">
      {kind === 'image' && (
        <a href={url} target="_blank" rel="noreferrer" aria-label={m.host_content_open_image()} className="w-fit rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <img src={url} alt={m.host_content_image_alt()} loading="lazy" className={cn('max-h-48 max-w-full rounded-md border bg-muted object-contain', onScreen ? 'border-primary ring-1 ring-primary' : 'border-border')} />
        </a>
      )}
      {kind === 'video' && (
        <video src={url} controls muted preload="metadata" aria-label={m.host_content_video_label()} className="max-h-56 max-w-full rounded-md border border-border bg-muted" />
      )}
      {kind === 'audio' && <audio src={url} controls muted preload="metadata" aria-label={m.host_content_audio_label()} className="w-full max-w-md" />}
      <figcaption className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Icon aria-hidden="true" className="size-3.5" />
        <span>{label()}</span>
        {onScreen && kind === 'image' && <span className="sr-only">{m.host_media_on_screen()}</span>}
        {placement === 'background' && <span>{m.host_content_background()}</span>}
      </figcaption>
    </figure>
  );
}
