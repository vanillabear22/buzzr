import { Copy, UserX } from 'lucide-react';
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
import { Label } from '@/ui/label';
import type { HostView } from '../../../shared/game/index.ts';

interface HostLobbyProps {
  view: HostView;
  hostToken: string;
  /** Выполняет вызов и показывает ошибку экрана. */
  run: (action: () => Promise<unknown>) => Promise<unknown>;
}

/** Резервный путь для пульта, открытого по HTTP с другого устройства в LAN. */
function copyThroughSelection(value: string): boolean {
  const previous = document.activeElement;
  const field = document.createElement('textarea');
  field.value = value;
  field.readOnly = true;
  field.className = 'pointer-events-none fixed left-0 top-0 size-px opacity-0';
  document.body.append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
  }
}

/** Лобби ведущего: пакет, приглашение игроков и запуск партии. */
export function HostLobby({ view, hostToken, run }: HostLobbyProps) {
  const addresses = useGameStore((s) => s.addresses);
  const hostReady = useGameStore((s) => s.hostReady);
  const start = useHostIntent();
  const [uploading, setUploading] = useState(false);
  const [copyResult, setCopyResult] = useState<{ url: string; ok: boolean } | null>(null);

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

  async function copyJoinUrl(url: string) {
    let ok: boolean;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        ok = true;
      } else {
        ok = copyThroughSelection(url);
      }
    } catch {
      ok = copyThroughSelection(url);
    }
    setCopyResult({ url, ok });
  }

  const currentCopyResult = copyResult?.url === addresses?.joinUrl ? copyResult : null;

  return (
    <div className="grid gap-5 pt-1 2xl:gap-7 2xl:text-base 2xl:[--text-xs:0.875rem] 2xl:[--text-sm:1rem] 2xl:[--text-base:1.125rem] 2xl:[&_button[data-size=sm]]:min-h-10">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-8 2xl:gap-12">
        <section aria-labelledby="lobby-pack-heading" className="grid min-w-0 gap-3">
          <h2 id="lobby-pack-heading" className="text-base font-semibold">{m.host_lobby_pack_title()}</h2>
          <RoomPack hostToken={hostToken} selected={view.pack} starting={start.busy} onUploadingChange={setUploading} />
          <PackHistory ready={hostReady} selectingDisabled={uploading || start.busy} />
        </section>

        <div className="grid min-w-0 gap-4 border-t border-border pt-4 lg:border-t-0 lg:pt-0">
          <section aria-label={m.host_lobby_invite()} className="grid min-w-0 gap-3">
            <div className="flex items-start gap-4 2xl:gap-6">
              {addresses && (
                <QrCode value={addresses.joinUrl} label={m.host_lobby_qr()} className="w-24 shrink-0 sm:w-28 2xl:w-40" />
              )}
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{m.host_lobby_room_code()}</p>
                <p
                  aria-label={m.host_lobby_room_code_aria({ code: view.code.split('').join(' ') })}
                  className="font-mono text-3xl font-semibold tracking-[0.16em] text-foreground 2xl:text-4xl"
                >
                  {view.code}
                </p>
                {addresses ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    disabled={!connected || !hostReady}
                    onClick={() => void copyJoinUrl(addresses.joinUrl)}
                  >
                    <Copy aria-hidden="true" />
                    {m.host_lobby_copy_link()}
                  </Button>
                ) : <p className="mt-1 text-sm text-muted-foreground">{m.host_lobby_address_searching()}</p>}
                <p role="status" className={currentCopyResult?.ok === false ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
                  {currentCopyResult && (currentCopyResult.ok ? m.host_lobby_link_copied() : m.host_lobby_copy_failed())}
                </p>
              </div>
            </div>
            {addresses && addresses.addresses.length > 1 && (
              <div className="flex flex-col items-start gap-1.5">
                <Label htmlFor="address" className="text-xs text-muted-foreground">{m.host_lobby_address()}</Label>
                <select
                  id="address"
                  value={addresses.selected}
                  onChange={onAddress}
                  aria-describedby="lobby-address-hint"
                  className="h-8 w-full max-w-80 rounded-md border border-input bg-input/30 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 2xl:h-10"
                >
                  {addresses.addresses.map((item) => (
                    <option key={item.address} value={item.address} className="bg-stage">
                      {item.address} ({item.interfaceName})
                    </option>
                  ))}
                </select>
                <p id="lobby-address-hint" className="text-xs text-muted-foreground">{m.host_lobby_address_hint()}</p>
              </div>
            )}
          </section>

          <section aria-labelledby="lobby-players-heading" className="min-w-0 space-y-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <h2 id="lobby-players-heading" className="text-base font-semibold">
                {m.host_lobby_players_title({ count: view.players.length })}
              </h2>
              {view.spectators.length > 0 && (
                <span className="text-sm text-muted-foreground">{m.host_spectators({ count: view.spectators.length })}</span>
              )}
            </div>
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
          </section>
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3 border-t border-border pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            className="2xl:h-11"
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
        <SettingsForm settings={view.settings} disabled={!connected || !hostReady} />
      </div>
    </div>
  );
}
