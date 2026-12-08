import { UserX } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { SettingsForm } from '@/features/host/SettingsForm';
import { useHostIntent } from '@/features/host/use-host-intent';
import { PlayerList } from '@/features/lobby/PlayerList';
import { RoomPack } from '@/features/packs/RoomPack';
import { PackHistory } from '@/features/packs/PackHistory';
import { QrCode } from '@/features/qr/QrCode';
import { m } from '@/i18n';
import { call } from '@/lib/socket';
import { useGameStore } from '@/lib/store';
import { Button } from '@/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/ui/card';
import { Label } from '@/ui/label';
import type { HostView } from '../../../shared/game/index.ts';

interface HostLobbyProps {
  view: HostView;
  hostToken: string;
  /** Выполняет вызов и показывает ошибку экрана. */
  run: (action: () => Promise<unknown>) => Promise<unknown>;
}

/** Лобби по шагам: пакет, игроки с приглашением, запуск игры. */
export function HostLobby({ view, hostToken, run }: HostLobbyProps) {
  const addresses = useGameStore((s) => s.addresses);
  const hostReady = useGameStore((s) => s.hostReady);
  const start = useHostIntent();
  const [uploading, setUploading] = useState(false);

  const connected = useGameStore((s) => s.connected);
  const canStart = view.pack !== null && view.players.length > 0;
  const startHint = !connected
    ? m.host_lobby_hint_offline()
    : !hostReady
      ? m.host_lobby_hint_connecting()
      : uploading
        ? m.host_lobby_hint_uploading()
        : !view.pack
          ? m.host_lobby_hint_no_pack()
          : view.players.length === 0
            ? m.host_lobby_hint_no_players()
            : null;

  const onAddress = (event: ChangeEvent<HTMLSelectElement>) =>
    void run(() => call('host:setAddress', { address: event.target.value }));

  return (
    <div className="grid gap-4">
      <Card className="min-w-0 gap-4">
        <CardHeader>
          <CardTitle className="text-base">{m.host_lobby_pack_title()}</CardTitle>
        </CardHeader>
        <CardContent>
          {!view.pack && <p className="mb-4 text-sm text-muted-foreground">{m.host_lobby_pack_pick()}</p>}
          <RoomPack hostToken={hostToken} selected={view.pack} starting={start.busy} onUploadingChange={setUploading} />
        </CardContent>
      </Card>
      <PackHistory ready={hostReady} selectingDisabled={uploading || start.busy} />

      <Card className="gap-4">
        <CardHeader>
          <CardTitle className="text-base">
            {m.host_lobby_players_title({ count: view.players.length })}
            {view.spectators.length > 0 && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {m.host_spectators({ count: view.spectators.length })}
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]">
          <div className="min-w-0">
            <PlayerList
              players={view.players}
              renderAction={(player) => (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={m.host_lobby_kick({ name: player.name })}
                  title={m.host_lobby_kick({ name: player.name })}
                  disabled={!connected || !hostReady}
                  onClick={() => void run(() => call('host:removePlayer', { playerId: player.id }))}
                >
                  <UserX aria-hidden="true" />
                </Button>
              )}
            />
          </div>
          <section aria-label={m.host_lobby_invite()} className="flex min-w-0 flex-col gap-3 md:border-l md:border-border md:pl-6">
            <div>
              <p className="text-xs text-muted-foreground">{m.host_lobby_room_code()}</p>
              <p
                aria-label={m.host_lobby_room_code_aria({ code: view.code.split('').join(' ') })}
                className="font-mono text-4xl font-semibold tracking-[0.2em] text-foreground"
              >
                {view.code}
              </p>
            </div>
            {addresses ? (
              <>
                <div>
                  <p className="text-xs text-muted-foreground">{m.host_lobby_join_link()}</p>
                  <p className="font-mono text-base break-all text-foreground">{addresses.joinUrl}</p>
                </div>
                <QrCode value={addresses.joinUrl} label={m.host_lobby_qr({ url: addresses.joinUrl })} className="max-w-56" />
                {addresses.addresses.length > 1 && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="address">{m.host_lobby_address()}</Label>
                    <select
                      id="address"
                      value={addresses.selected}
                      onChange={onAddress}
                      className="h-9 w-full rounded-md border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      {addresses.addresses.map((item) => (
                        <option key={item.address} value={item.address} className="bg-stage">
                          {item.address} ({item.interfaceName})
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-muted-foreground">{m.host_lobby_address_hint()}</p>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{m.host_lobby_address_searching()}</p>
            )}
          </section>
        </CardContent>
      </Card>

      <SettingsForm settings={view.settings} disabled={!connected || !hostReady} />

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          size="lg"
          disabled={!canStart || !connected || !hostReady || start.busy || uploading}
          aria-describedby={startHint ? 'start-hint' : undefined}
          onClick={() => void start.run({ type: 'start' })}
        >
          {m.host_lobby_start()}
        </Button>
        {startHint && (
          <p id="start-hint" className="text-sm text-muted-foreground">
            {startHint}
          </p>
        )}
        {start.error && (
          <p role="alert" className="text-sm text-destructive">
            {start.error}
          </p>
        )}
      </div>
    </div>
  );
}
