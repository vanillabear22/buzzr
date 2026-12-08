import { ExternalLink, UserX } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { PlayerList } from '@/features/lobby/PlayerList';
import { ConnectionBanner } from '@/features/lobby/ConnectionBanner';
import { PackLibrary } from '@/features/packs/PackLibrary';
import { QrCode } from '@/features/qr/QrCode';
import { describeError } from '@/lib/ack';
import { plural } from '@/lib/format';
import { useHostSession } from '@/lib/hooks/use-host-session';
import { call } from '@/lib/socket';
import { useGameStore } from '@/lib/store';
import { Button } from '@/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/ui/card';
import { Label } from '@/ui/label';

/** Пульт ведущего: тихий рабочий инструмент. Игровых фаз пока нет, только лобби. */
export function HostScreen() {
  const { state: session, retry } = useHostSession();
  const view = useGameStore((s) => s.host);
  const addresses = useGameStore((s) => s.addresses);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(describeError(e));
    }
  }

  const onAddress = (event: ChangeEvent<HTMLSelectElement>) =>
    void run(() => call('host:setAddress', { address: event.target.value }));

  return (
    <div className="min-h-screen">
      <ConnectionBanner />
      <main className="mx-auto flex max-w-6xl flex-col gap-4 p-4 md:p-6">
        <header className="flex items-baseline justify-between">
          <h1 className="text-xl font-semibold">Пульт ведущего</h1>
          <p className="text-sm text-muted-foreground">Лобби</p>
        </header>

        {session.status === 'forbidden' && (
          <Card className="max-w-xl gap-2 py-4">
            <CardHeader className="px-4">
              <CardTitle>Пульт открывается на компьютере с игрой</CardTitle>
            </CardHeader>
            <CardContent className="px-4 text-sm text-muted-foreground">
              Пульт ведущего открывается на компьютере, где запущена игра. Игрокам — отсканировать QR.
            </CardContent>
          </Card>
        )}
        {session.status === 'error' && (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
            <p className="text-destructive">{session.message} Повторяем автоматически.</p>
            <Button type="button" size="sm" variant="outline" onClick={retry}>
              Повторить
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {session.status !== 'ready' || !view ? (
          session.status === 'connecting' && <p className="text-sm text-muted-foreground">Создаём комнату…</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
            <div className="flex flex-col gap-4">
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

            <div className="flex flex-col gap-4">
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
                  <CardTitle className="text-sm">Пакеты</CardTitle>
                </CardHeader>
                <CardContent className="px-4">
                  <PackLibrary hostToken={session.session.hostToken} selectedId={view.pack?.id ?? null} />
                </CardContent>
              </Card>

              <div className="flex items-center gap-3">
                <Button type="button" disabled aria-describedby="start-hint">
                  Начать игру
                </Button>
                <p id="start-hint" className="text-sm text-muted-foreground">
                  Появится на этапе 3
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
