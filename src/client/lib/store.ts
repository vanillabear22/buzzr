import { create } from 'zustand';
import type { HostView, PlayerView, ScreenView } from '../../shared/game/index.ts';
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
  /** Хост удалил этого игрока. */
  removed: boolean;
  /** Комнату взял другой пульт: этот не возвращается сам, пока ведущий не нажмёт «Управлять отсюда». */
  hostReplaced: boolean;
  /**
   * Сдвиг часов сервера относительно локальных, мс. Пока на этом соединении нет замера с RTT (`clock:sync`),
   * берётся грубо из `serverNow` view; после замера view его не перезаписывают.
   */
  clockOffset: number;
  clockSynced: boolean;
  setClockOffset: (offset: number) => void;
  setConnected: (connected: boolean) => void;
  setHost: (view: HostView) => void;
  setAddresses: (addresses: HostAddresses) => void;
  setScreen: (view: ScreenView) => void;
  setJoinUrl: (joinUrl: string) => void;
  setPlayer: (view: PlayerView) => void;
  markRemoved: () => void;
  setHostReplaced: (replaced: boolean) => void;
  clearRemoved: () => void;
}

/** Грубый сдвиг по view до замера: считается в момент получения view, а не в render. */
function viewOffset(state: GameStore, serverNow: number): Partial<Pick<GameStore, 'clockOffset'>> {
  return state.clockSynced ? {} : { clockOffset: serverNow - Date.now() };
}

export const useGameStore = create<GameStore>()((set) => ({
  connected: false,
  host: null,
  hostReady: false,
  addresses: null,
  screen: null,
  joinUrl: null,
  player: null,
  removed: false,
  hostReplaced: false,
  clockOffset: 0,
  clockSynced: false,
  setConnected: (connected) => set(connected ? { connected } : { connected, hostReady: false, clockSynced: false }),
  setClockOffset: (clockOffset) => set({ clockOffset, clockSynced: true }),
  setHost: (host) => set((state) => ({ host, hostReady: true, ...viewOffset(state, host.serverNow) })),
  setAddresses: (addresses) => set({ addresses }),
  setScreen: (screen) => set((state) => ({ screen, ...viewOffset(state, screen.serverNow) })),
  setJoinUrl: (joinUrl) => set({ joinUrl }),
  setPlayer: (player) => set((state) => ({ player, removed: false, ...viewOffset(state, player.serverNow) })),
  markRemoved: () => set({ removed: true, player: null }),
  setHostReplaced: (hostReplaced) => set(hostReplaced ? { hostReplaced, hostReady: false } : { hostReplaced }),
  /** Только снимает флаг: view:player приходит до ack входа, сбрасывать его нельзя. */
  clearRemoved: () => set({ removed: false }),
}));
