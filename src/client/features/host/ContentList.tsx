import { FileCode2, Film, ImageIcon, Volume2 } from 'lucide-react';
import type { ContentItem } from '../../../shared/pack/index.ts';

const MEDIA = {
  image: { label: 'Изображение', Icon: ImageIcon },
  audio: { label: 'Аудио', Icon: Volume2 },
  video: { label: 'Видео', Icon: Film },
  html: { label: 'HTML', Icon: FileCode2 },
} as const;

/** Контент вопроса для ведущего: текст как есть, медиа — тип и имя файла (воспроизводит общий экран). */
export function ContentList({ items }: { items: readonly ContentItem[] }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Без контента.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item, index) => (
        <li key={index}>
          {item.kind === 'text' ? (
            <>
              {item.placement === 'replic' && <p className="text-xs text-muted-foreground">Реплика ведущего</p>}
              <p className={item.placement === 'replic' ? 'text-base italic' : 'text-lg leading-snug'}>{item.text}</p>
            </>
          ) : (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              {(() => {
                const { label, Icon } = MEDIA[item.kind];
                return (
                  <>
                    <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
                    <span>{label}</span>
                  </>
                );
              })()}
              <span className="break-all font-mono text-xs text-muted-foreground">{item.src}</span>
              {item.placement === 'background' && <span className="text-xs text-muted-foreground">фоном</span>}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
