import { ExternalLink, UserX } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { useHostIntent } from '@/features/host/use-host-intent';
import { PlayerList } from '@/features/lobby/PlayerList';
import { RoomPack } from '@/features/packs/RoomPack';
import { QrCode } from '@/features/qr/QrCode';
import { plural } from '@/lib/format';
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
  run: (action: () => Promise<unknown>) => Promise<void>;
}

/** Лобби: код и QR, игроки, пакет, запуск игры. */
export function HostLobby({ view, hostToken, run }: HostLobbyProps) {
  const addresses = useGameStore((s) => s.addresses);
  const hostReady = useGameStore((s) => s.hostReady);
  const start = useHostIntent();
  const [uploading, setUploading] = useState(false);

  const canStart = view.pack !== null && view.players.length > 0;
  const startHint = !view.pack ? 'Сначала загрузите пакет.' : view.players.length === 0 ? 'Нужен хотя бы один игрок.' : null;

  const onAddress = (event: ChangeEvent<HTMLSelectElement>) =>
    void run(() => call('host:setAddress', { address: event.target.value }));

  return (
    <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card className="gap-4 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm font-medium text-muted-foreground">Код комнаты</CardTitle>
            <p className="font-mono text-4xl font-semibold tracking-[0.3em]" aria-label={`Код комнаты ${view.code.split('').join(' ')}`}>
              {view.code}
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 px-4">
            {addresses ? (
              <>
                <QrCode value={addresses.joinUrl} label={`QR-код для входа игроков: ${addresses.joinUrl}`} className="mx-auto max-w-56" />
                <p className="break-all text-center font-mono text-xs text-muted-foreground">{addresses.joinUrl}</p>
                {addresses.addresses.length > 1 && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="address">Адрес в сети</Label>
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
                    <p className="text-xs text-muted-foreground">Если телефон не открывает ссылку, выберите другой адрес.</p>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Ищем адрес в сети…</p>
            )}
            <Button asChild variant="outline" size="sm">
              <a href={`/screen/${view.code}`} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden="true" />
                Открыть общий экран
              </a>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm">
              Игроки · {view.players.length}
              <span className="ml-2 font-normal text-muted-foreground">
                {view.spectators.length} {plural(view.spectators.length, ['зритель', 'зрителя', 'зрителей'])}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <PlayerList
              players={view.players}
              renderAction={(player) => (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Удалить игрока ${player.name}`}
                  onClick={() => void run(() => call('host:removePlayer', { playerId: player.id }))}
                >
                  <UserX aria-hidden="true" />
                </Button>
              )}
            />
          </CardContent>
        </Card>

        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-sm">Пакет</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <RoomPack hostToken={hostToken} selected={view.pack} starting={start.busy} onUploadingChange={setUploading} />
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            disabled={!canStart || !hostReady || start.busy || uploading}
            aria-describedby={startHint ? 'start-hint' : undefined}
            onClick={() => void start.run({ type: 'start' })}
          >
            Начать игру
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
    </div>
  );
}
