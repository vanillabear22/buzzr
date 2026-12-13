import { useState } from 'react';
import type { RoomSummary } from '../../../shared/protocol/index.ts';
import { m } from '@/i18n';
import { formatRelative } from '@/lib/format';
import { Button } from '@/ui/button';

function phaseLabel(phase: string): string {
  if (phase === 'lobby') return m.host_rooms_phase_lobby();
  if (phase === 'finished') return m.host_rooms_phase_finished();
  return m.host_rooms_phase_playing();
}

/** Пульт без своей комнаты: взять одну из активных (сессия потеряна) или начать новую. */
export function ChooseRoom({ rooms, onChoose }: { rooms: readonly RoomSummary[]; onChoose: (code: string | null) => void }) {
  const [now] = useState(() => Date.now());
  return (
    <section aria-labelledby="choose-room-heading" className="flex max-w-2xl flex-col gap-3">
      <h1 id="choose-room-heading" className="font-title text-xl font-bold">{m.host_rooms_title()}</h1>
      <p className="text-haze">{m.host_rooms_hint()}</p>
      <ul className="flex flex-col gap-1.5">
        {rooms.map((room) => (
          <li key={room.code} className="flex items-center gap-3 rounded-lg bg-stage px-4 py-2.5">
            <span className="font-mono text-base font-semibold">{room.code}</span>
            <span className="min-w-0 flex-1 truncate">
              {[room.packName ?? m.host_rooms_no_pack(), phaseLabel(room.phase),
                m.host_rooms_players({ connected: room.connectedPlayers, total: room.players }),
                room.hostConnected ? m.host_rooms_host_on() : null,
                formatRelative(new Date(room.lastActiveAt).toISOString(), now)].filter(Boolean).join(' · ')}
            </span>
            <Button type="button" size="sm" onClick={() => onChoose(room.code)}>{m.host_rooms_take()}</Button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" className="self-start" onClick={() => onChoose(null)}>{m.host_rooms_new()}</Button>
    </section>
  );
}
