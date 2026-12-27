import { X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ClaimRequests } from '@/features/host/ClaimRequests';
import { classifyTarget } from '@/features/host/hotkeys';
import { RandomSpecials } from '@/features/host/RandomSpecials';
import { Segmented, SettingsForm } from '@/features/host/SettingsForm';
import { useHostIntent } from '@/features/host/use-host-intent';
import { PlayerList } from '@/features/lobby/PlayerList';
import { RoomPack } from '@/features/packs/RoomPack';
import { PackHistory } from '@/features/packs/PackHistory';
import { QrCode } from '@/features/qr/QrCode';
import { m } from '@/i18n';
import { call } from '@/lib/socket';
import { useGameStore } from '@/lib/store';
import { BottomBar } from '@/ui/app-bar';
import { Button } from '@/ui/button';
import { Kbd } from '@/ui/kbd';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select';
import type { GameSettings, HostView, RandomSpecials as RandomSpecialsChoice } from '../../../shared/game/index.ts';

interface HostLobbyProps {
  view: HostView;
  hostToken: string;
  /** Выполняет вызов и показывает ошибку экрана. */
  run: (action: () => Promise<unknown>) => Promise<unknown>;
}

/** «Кнопка 5 с · ответ 15 с · счёт виден». */
function settingsSummary(settings: GameSettings): string {
  return m.host_lobby_summary({
    buzz: settings.buzzSec,
    answer: settings.answerSec,
    scores: settings.showPlayerScores ? m.host_lobby_scores_shown() : m.host_lobby_scores_hidden(),
  });
}

/** Лобби ведущего (Host-Lobby-*): пакет и история слева, приглашение и игроки справа, внизу — запуск. */
export function HostLobby({ view, hostToken, run }: HostLobbyProps) {
  const addresses = useGameStore((s) => s.addresses);
  const hostReady = useGameStore((s) => s.hostReady);
  const connected = useGameStore((s) => s.connected);
  const start = useHostIntent();
  const [uploading, setUploading] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [specials, setSpecials] = useState<RandomSpecialsChoice | null>(null);

  const online = connected && hostReady;
  const canStart = view.pack !== null && view.players.length > 0 && online && !start.busy && !uploading;
  const startHint = !connected
    ? m.host_lobby_hint_offline()
    : !hostReady
      ? m.host_lobby_hint_connecting()
      : uploading
        ? m.error_pack_importing()
        : !view.pack
          ? m.host_lobby_hint_no_pack()
          : view.players.length === 0
            ? m.host_lobby_hint_no_players()
            : null;

  // Enter — «Начать игру», когда фокус не в поле, не на кнопке и не в диалоге
  const { run: startRun } = start;
  const startGame = useCallback(() => void startRun({ type: 'start', randomSpecials: specials ?? undefined }), [startRun, specials]);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== 'Enter' && event.code !== 'NumpadEnter') return;
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !canStart) return;
      if (classifyTarget(event.target instanceof HTMLElement ? event.target : null) !== 'free') return;
      event.preventDefault();
      startGame();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canStart, startGame]);

  const onAddress = (address: string) => void run(() => call('host:setAddress', { address }));

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <RoomPack hostToken={hostToken} selected={view.pack} starting={start.busy} onUploadingChange={setUploading} />
          {view.pack && <RandomSpecials value={specials} onChange={setSpecials} />}
          <section className="rounded-xl bg-stage px-6 py-2">
            <Segmented
              label={m.host_mode_label()}
              value={view.hostMode}
              disabled={!online}
              options={[
                { value: 'human', label: m.host_mode_human(), hint: m.host_mode_human_hint() },
                { value: 'auto', label: m.host_mode_auto(), hint: m.host_mode_auto_hint() },
              ]}
              onChange={(mode) => void run(() => call('host:action', { type: 'setHostMode', mode }))}
            />
          </section>
          <PackHistory ready={hostReady} />
        </div>

        <div className="flex w-full shrink-0 flex-col gap-4 lg:w-[440px]">
          <section aria-label={m.host_lobby_invite()} className="flex items-center gap-5 rounded-xl bg-stage p-5">
            {addresses && (
              <div className="shrink-0 rounded-xl bg-paper p-2.5">
                <QrCode value={addresses.joinUrl} label={m.host_lobby_qr()} className="size-[140px] rounded-none" />
              </div>
            )}
            <div className="flex min-w-0 flex-col gap-2">
              <span className="text-[13px] text-haze">{m.common_room_code()}</span>
              <span
                aria-label={m.host_lobby_room_code_aria({ code: view.code.split('').join(' ') })}
                className="font-mono text-[40px] leading-none font-semibold tracking-[0.08em]"
              >
                {view.code}
              </span>
              {!addresses && <span className="text-xs text-haze">{m.host_lobby_address_searching()}</span>}
              {addresses && <span className="text-xs text-haze">{m.host_lobby_tv()} <span className="whitespace-nowrap text-paper">{new URL(addresses.joinUrl).host}/tv</span></span>}
              {addresses && addresses.addresses.length > 1 && (
                <>
                  <Select value={addresses.selected} onValueChange={onAddress} disabled={!online}>
                    <SelectTrigger size="sm" aria-label={m.host_lobby_address()} aria-describedby="lobby-address-hint" className="max-w-full text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {addresses.addresses.map((item) => (
                        <SelectItem key={item.address} value={item.address} className="text-xs">
                          {item.address} ({item.interfaceName})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p id="lobby-address-hint" className="text-xs leading-snug text-haze">{m.host_lobby_address_hint()}</p>
                </>
              )}
            </div>
          </section>

          <ClaimRequests view={view} disabled={!online} />
          <PlayerList
            players={view.players}
            renderAction={(player) => (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="size-7 text-haze"
                aria-label={m.host_lobby_kick({ name: player.name })}
                title={m.host_lobby_kick({ name: player.name })}
                disabled={!online}
                onClick={() => void run(() => call('host:removePlayer', { playerId: player.id }))}
              >
                <X aria-hidden="true" className="size-3.5" />
              </Button>
            )}
          />
        </div>
      </div>

      <BottomBar>
        <Button type="button" variant="secondary" size="bar" onClick={() => setSettingsOpen(true)}>
          {m.host_settings_open()}
        </Button>
        <span className="text-[13px] text-haze">{settingsSummary(view.settings)}</span>
        <span className="flex-1" />
        {start.error && <p role="alert" className="text-[13px] text-destructive">{start.error}</p>}
        {startHint && <p id="start-hint" className="text-[13px] text-haze">{startHint}</p>}
        <Button
          type="button"
          size="main"
          className="disabled:bg-muted disabled:text-haze"
          disabled={!canStart}
          aria-describedby={startHint ? 'start-hint' : undefined}
          onClick={startGame}
        >
          {m.host_lobby_start()}
          <Kbd>Enter</Kbd>
        </Button>
      </BottomBar>

      <SettingsForm hostMode={view.hostMode} settings={view.settings} disabled={!online} open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}
