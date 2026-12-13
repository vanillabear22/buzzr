import { Monitor, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';
import { Slider } from 'radix-ui';
import { useState } from 'react';
import type { MediaStatus } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import type { ScreenClip } from './screen-clips.ts';
import type { useScreenMedia } from './use-screen-media.ts';

type ScreenMedia = ReturnType<typeof useScreenMedia>;

function time(seconds: number): string {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function MediaSlider({ label, valueText, value, max, step, disabled, className, onCommit }: {
  label: string;
  valueText: (value: number) => string;
  value: number;
  max: number;
  step: number;
  disabled: boolean;
  className?: string;
  onCommit: (value: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const displayed = Math.min(draft ?? value, max);
  return (
    <Slider.Root
      className={cn('relative flex h-4 touch-none items-center select-none data-disabled:opacity-50', className)}
      value={[displayed]}
      max={max}
      step={step}
      disabled={disabled}
      // пробел и стрелки двигают ползунок, а не запускают горячие клавиши пульта
      onKeyDown={(event) => event.stopPropagation()}
      onValueChange={([next]) => setDraft(next ?? null)}
      onValueCommit={([next]) => {
        if (next === undefined) return;
        void onCommit(next).finally(() => setDraft((current) => (current === next ? null : current)));
      }}
      onPointerCancel={() => setDraft(null)}
    >
      <Slider.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-muted">
        <Slider.Range className="absolute h-full rounded-full bg-primary" />
      </Slider.Track>
      <Slider.Thumb
        aria-label={label}
        aria-valuetext={valueText(displayed)}
        className="block size-4 rounded-full bg-paper focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      />
    </Slider.Root>
  );
}

function ClipRow({ clip, status, online, send }: {
  clip: ScreenClip;
  status: MediaStatus | undefined;
  online: boolean;
  send: ScreenMedia['send'];
}) {
  const label = clip.kind === 'video' ? m.host_media_video() : m.host_media_audio();
  const head = <span className="w-16 shrink-0 text-[13px] font-semibold text-haze">{label}</span>;
  if (!status || status.state === 'unavailable') {
    return (
      <div className="flex items-center gap-3">
        {head}
        <p className="text-[13px] text-haze">{m.host_media_screen_unavailable()}</p>
      </div>
    );
  }
  const { context, index, state, duration, position, volume } = status;
  const target = { context, index };
  const playing = state === 'playing';
  const iconButton = 'size-10 rounded-lg [&_svg]:size-[18px]';
  return (
    <div className="flex items-center gap-3">
      {head}
      <Button type="button" variant="secondary" className={iconButton} disabled={!online}
        aria-label={playing ? m.host_media_screen_pause() : m.host_media_screen_play()}
        onClick={() => void send({ ...target, type: playing ? 'pause' : 'play' })}>
        {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </Button>
      <Button type="button" variant="secondary" className={iconButton} disabled={!online}
        aria-label={m.host_media_screen_restart()}
        onClick={() => void send({ ...target, type: 'restart' })}>
        <RotateCcw aria-hidden="true" />
      </Button>
      <span className="mx-2 flex min-w-0 flex-1 items-center gap-3 font-mono text-xs text-haze tabular-nums">
        <span>{time(position)}</span>
        <MediaSlider
          label={m.host_media_screen_position()}
          valueText={(value) => (duration === null ? time(value) : `${time(value)} / ${time(duration)}`)}
          value={position}
          max={duration || Math.max(1, position)}
          step={0.1}
          disabled={!online || !duration}
          className="grow"
          onCommit={(value) => send({ ...target, type: 'seek', position: value })}
        />
        <span>{duration === null ? '–:––' : time(duration)}</span>
      </span>
      <Volume2 aria-hidden="true" className="size-[18px] shrink-0 text-haze" />
      <MediaSlider
        label={m.host_media_screen_volume()}
        valueText={(value) => m.host_media_screen_volume_percent({ value: Math.round(value * 100) })}
        value={volume}
        max={1}
        step={0.01}
        disabled={!online}
        className="w-[90px] shrink-0"
        onCommit={(value) => send({ ...target, type: 'volume', volume: value })}
      />
      <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-muted" />
      <span className="inline-flex shrink-0 items-center gap-2 text-[13px] text-haze">
        <Monitor aria-hidden="true" className="size-4" />
        {m.host_media_on_screen()}
      </span>
    </div>
  );
}

/** Панель медиа под карточкой вопроса (макет Host-Game-Media): клипы на общем экране. */
export function ScreenMediaPanel({ media, clips }: { media: ScreenMedia; clips: readonly ScreenClip[] }) {
  if (!media.context || clips.length === 0) return null;
  const { context, online, send } = media;
  const blocked = clips.some((clip) => media.statusOf(clip.index)?.state === 'blocked');
  return (
    <section aria-label={m.host_media_screen_controls()} className="flex shrink-0 flex-col gap-3 rounded-xl bg-stage px-5 py-4">
      {clips.map((clip) => (
        <ClipRow key={clip.index} clip={clip} status={media.statusOf(clip.index)} online={online} send={send} />
      ))}
      {(!media.played || blocked) && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" variant="secondary" disabled={!online}
            onClick={() => void send({ type: 'enableSound', context })}>
            <Volume2 aria-hidden="true" />
            {m.host_media_screen_enable_sound()}
          </Button>
          {blocked && <p role="status" className="text-[13px] text-haze">{m.host_media_screen_sound_blocked()}</p>}
        </div>
      )}
      {media.error && <p role="alert" className="text-sm text-destructive">{media.error}</p>}
    </section>
  );
}
