import { Pause, Play, RotateCcw } from 'lucide-react';
import { Slider } from 'radix-ui';
import { useState } from 'react';
import type { MediaCommand, MediaStatus } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { Button } from '@/ui/button';

type SendMediaCommand = (command: MediaCommand) => Promise<void>;

function time(seconds: number): string {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function MediaSlider({ label, displayValue, value, max, step, disabled, onCommit }: {
  label: string;
  displayValue: (value: number) => string;
  value: number;
  max: number;
  step: number;
  disabled: boolean;
  onCommit: (value: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const displayed = Math.min(draft ?? value, max);
  const displayedText = displayValue(displayed);
  return (
    <div className="grid gap-1" onKeyDown={event => event.stopPropagation()}>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="font-mono tabular-nums">{displayedText}</span>
      </div>
      <Slider.Root
        className="relative flex h-5 w-full touch-none items-center select-none data-disabled:opacity-50"
        value={[displayed]}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={([next]) => setDraft(next ?? null)}
        onValueCommit={([next]) => {
          if (next === undefined) return;
          void onCommit(next).finally(() => setDraft(current => current === next ? null : current));
        }}
        onPointerCancel={() => setDraft(null)}
      >
        <Slider.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-muted">
          <Slider.Range className="absolute h-full bg-primary" />
        </Slider.Track>
        <Slider.Thumb
          aria-label={label}
          aria-valuetext={displayedText}
          className="block size-4 rounded-full border border-primary bg-background shadow-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </Slider.Root>
    </div>
  );
}

export function ScreenMediaControls({ status, online, send }: {
  status: MediaStatus | undefined;
  online: boolean;
  send: SendMediaCommand;
}) {
  if (!status || status.state === 'unavailable') {
    return <p className="text-xs text-muted-foreground">{m.host_media_screen_unavailable()}</p>;
  }
  const { context, index, state, duration, position, volume } = status;
  const target = { context, index };
  const playing = state === 'playing';
  return (
    <fieldset className="grid min-w-0 gap-2 rounded-md border border-border p-2">
      <legend className="px-1 text-xs text-muted-foreground">{m.host_media_screen_controls()}</legend>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!online}
          onClick={() => void send({ ...target, type: playing ? 'pause' : 'play' })}>
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          {playing ? m.host_media_screen_pause() : m.host_media_screen_play()}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={!online}
          onClick={() => void send({ ...target, type: 'restart' })}>
          <RotateCcw aria-hidden="true" />
          {m.host_media_screen_restart()}
        </Button>
      </div>
      <MediaSlider
        label={m.host_media_screen_position()}
        displayValue={value => duration === null ? time(value) : `${time(value)} / ${time(duration)}`}
        value={position}
        max={duration || Math.max(1, position)}
        step={0.1}
        disabled={!online || !duration}
        onCommit={value => send({ ...target, type: 'seek', position: value })}
      />
      <MediaSlider
        label={m.host_media_screen_volume()}
        displayValue={value => m.host_media_screen_volume_percent({ value: Math.round(value * 100) })}
        value={volume}
        max={1}
        step={0.01}
        disabled={!online}
        onCommit={value => send({ ...target, type: 'volume', volume: value })}
      />
    </fieldset>
  );
}
