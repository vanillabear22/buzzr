import { create } from 'zustand';
import type { HostView, PlayerView, ScreenView, SpectatorView } from '../../shared/game/index.ts';
import type { HostAddresses } from '../../shared/protocol/index.ts';

/** Последние view, пришедшие с сервера, и состояние соединения. Сервер — источник правды, клиент только хранит. */
export interface GameStore {
  connected: boolean;
  host: HostView | null;
  /** Сервер прислал пульт после входа ведущего в комнату на текущем соединении. */
  hostReady: boolean;
  addresses: HostAddresses | null;
  screen: ScreenView | null;
  /** Ссылка входа, которую сервер присылает общему экрану. */
  joinUrl: string | null;
  player: PlayerView | null;
  spectator: SpectatorView | null;
  /** Хост удалил этого игрока. */
  removed: boolean;
  /** Сдвиг часов: `serverNow` последнего view минус локальное время его получения, мс. */
  clockOffset: number;
  setConnected: (connected: boolean) => void;
  setHost: (view: HostView) => void;
  setAddresses: (addresses: HostAddresses) => void;
  setScreen: (view: ScreenView) => void;
  setJoinUrl: (joinUrl: string) => void;
  setPlayer: (view: PlayerView) => void;
  setSpectator: (view: SpectatorView) => void;
  markRemoved: () => void;
  clearRemoved: () => void;
}

/** Считается в момент получения view, а не в render. */
function offsetOf(serverNow: number): number {
  return serverNow - Date.now();
}

export const useGameStore = create<GameStore>()((set) => ({
  connected: false,
  host: null,
  hostReady: false,
  addresses: null,
  screen: null,
  joinUrl: null,
  player: null,
  spectator: null,
  removed: false,
  clockOffset: 0,
  setConnected: (connected) => set(connected ? { connected } : { connected, hostReady: false }),
  setHost: (host) => set({ host, hostReady: true, clockOffset: offsetOf(host.serverNow) }),
  setAddresses: (addresses) => set({ addresses }),
  setScreen: (screen) => set({ screen, clockOffset: offsetOf(screen.serverNow) }),
  setJoinUrl: (joinUrl) => set({ joinUrl }),
  setPlayer: (player) => set({ player, removed: false, clockOffset: offsetOf(player.serverNow) }),
  setSpectator: (spectator) => set({ spectator, clockOffset: offsetOf(spectator.serverNow) }),
  markRemoved: () => set({ removed: true, player: null }),
  /** Только снимает флаг: view:player приходит до ack входа, сбрасывать его нельзя. */
  clearRemoved: () => set({ removed: false }),
}));
