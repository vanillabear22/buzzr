import { useState } from 'react';
import type { RoomSummary } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { formatRelative } from '@/lib/format';
import { Button } from '@/ui/button';
import { Section } from '@/ui/section';

function phaseLabel(phase: string): string {
  if (phase === 'lobby') return m.common_lobby().toLowerCase();
  if (phase === 'finished') return m.common_results().toLowerCase();
  return m.host_rooms_phase_playing();
}

/** Пульт без своей комнаты: взять одну из активных (сессия потеряна) или начать новую. */
export function ChooseRoom({ rooms, onChoose }: { rooms: readonly RoomSummary[]; onChoose: (code: string | null) => void }) {
  const [now] = useState(() => Date.now());
  return (
    <Section title={m.host_rooms_title()} className="w-full max-w-2xl">
      <p className="text-haze">{m.host_rooms_hint()}</p>
      <ul className="flex flex-col gap-2">
        {rooms.map((room) => (
          <li key={room.code} className="flex items-center gap-3 rounded-lg bg-bar py-1 pr-1 pl-3">
            <span className="font-mono text-base font-semibold">{room.code}</span>
            <span className="min-w-0 flex-1 truncate">
              {[room.packName ?? m.host_rooms_no_pack(), phaseLabel(room.phase),
                m.host_rooms_players({ connected: room.connectedPlayers, total: room.players }),
                room.hostConnected ? m.host_rooms_host_on() : null,
                formatRelative(new Date(room.lastActiveAt).toISOString(), now)].filter(Boolean).join(' · ')}
            </span>
            <Button type="button" size="bar" onClick={() => onChoose(room.code)}>{m.host_rooms_take()}</Button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" size="bar" className="self-start" onClick={() => onChoose(null)}>{m.host_rooms_new()}</Button>
    </Section>
  );
}
