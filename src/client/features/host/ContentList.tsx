import { FileCode2, Film, ImageIcon, Volume2 } from 'lucide-react';
import { m } from '@/i18n';
import { Button } from '@/ui/button';
import { mediaUrl } from '../../../shared/game/index.ts';
import type { ContentItem } from '../../../shared/pack/index.ts';
import { ScreenMediaControls } from './ScreenMediaControls.tsx';
import { useScreenMedia } from './use-screen-media.ts';

const MEDIA = {
  image: { label: () => m.host_media_image(), Icon: ImageIcon },
  audio: { label: () => m.host_media_audio(), Icon: Volume2 },
  video: { label: () => m.host_media_video(), Icon: Film },
  html: { label: () => m.host_media_html(), Icon: FileCode2 },
} as const;

interface ContentListProps {
  items: readonly ContentItem[];
  packId?: string;
  mediaContext?: string | null;
}

/** Контент для ведущего и управление текущими клипами на общем экране. */
export function ContentList(props: ContentListProps) {
  return <ContentItems key={props.mediaContext} {...props} />;
}

function ContentItems({ items, packId, mediaContext = null }: ContentListProps) {
  const { statuses, online, played, error, send } = useScreenMedia(mediaContext);
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{m.host_content_empty()}</p>;
  const blocked = [...statuses.values()].some(status => status.state === 'blocked');
  return (
    <div className="grid gap-2">
      {mediaContext && (!played || blocked) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={!online}
            onClick={() => void send({ type: 'enableSound', context: mediaContext })}>
            <Volume2 aria-hidden="true" />
            {m.host_media_screen_enable_sound()}
          </Button>
          {blocked && <p role="status" className="text-xs text-muted-foreground">{m.host_media_screen_sound_blocked()}</p>}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <ul className="flex flex-col gap-2">
        {items.map((item, index) => (
          <li key={index}>
            {item.kind === 'text' ? (
              <>
                {item.placement === 'replic' && <p className="text-xs text-muted-foreground">{m.host_content_replic()}</p>}
                <p className={item.placement === 'replic' ? 'text-base italic' : 'text-[28px] leading-[1.4] font-medium'}>{item.text}</p>
              </>
            ) : packId && item.kind !== 'html' ? (
              <div className="grid gap-2">
                <MediaPreview kind={item.kind} placement={item.placement} url={mediaUrl(packId, item.src)} />
                {mediaContext && (item.kind === 'audio' || item.kind === 'video') && (
                  <ScreenMediaControls status={statuses.get(index)} online={online} send={send} />
                )}
              </div>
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

function MediaPreview({ kind, placement, url }: { kind: 'image' | 'audio' | 'video'; placement: 'screen' | 'background'; url: string }) {
  const { label, Icon } = MEDIA[kind];
  return (
    <figure className="flex flex-col gap-1.5">
      {kind === 'image' && (
        <a href={url} target="_blank" rel="noreferrer" aria-label={m.host_content_open_image()} className="w-fit rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <img src={url} alt={m.host_content_image_alt()} loading="lazy" className="max-h-48 max-w-full rounded-md border border-border bg-muted object-contain" />
        </a>
      )}
      {kind === 'video' && (
        <video src={url} controls muted preload="metadata" aria-label={m.host_content_video_label()} className="max-h-56 max-w-full rounded-md border border-border bg-muted" />
      )}
      {kind === 'audio' && <audio src={url} controls muted preload="metadata" aria-label={m.host_content_audio_label()} className="w-full max-w-md" />}
      <figcaption className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Icon aria-hidden="true" className="size-3.5" />
        <span>{label()}</span>
        {placement === 'background' && <span>{m.host_content_background()}</span>}
      </figcaption>
    </figure>
  );
}
