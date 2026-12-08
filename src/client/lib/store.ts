import { create } from 'zustand';
import type { HostView, PlayerView, ScreenView, SpectatorView } from '../../shared/game/index.ts';
import type { HostAddresses } from '../../shared/protocol/index.ts';

/** Последние view, пришедшие с сервера, и состояние соединения. Сервер — источник правды, клиент только хранит. */
export interface GameStore {
  connected: boolean;
  host: HostView | null;
  addresses: HostAddresses | null;
  screen: ScreenView | null;
  /** Ссылка входа, которую сервер присылает общему экрану. */
  joinUrl: string | null;
  player: PlayerView | null;
  spectator: SpectatorView | null;
  /** Хост удалил этого игрока. */
  removed: boolean;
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

export const useGameStore = create<GameStore>()((set) => ({
  connected: false,
  host: null,
  addresses: null,
  screen: null,
  joinUrl: null,
  player: null,
  spectator: null,
  removed: false,
  setConnected: (connected) => set({ connected }),
  setHost: (host) => set({ host }),
  setAddresses: (addresses) => set({ addresses }),
  setScreen: (screen) => set({ screen }),
  setJoinUrl: (joinUrl) => set({ joinUrl }),
  setPlayer: (player) => set({ player, removed: false }),
  setSpectator: (spectator) => set({ spectator }),
  markRemoved: () => set({ removed: true, player: null }),
  /** Только снимает флаг: view:player приходит до ack входа, сбрасывать его нельзя. */
  clearRemoved: () => set({ removed: false }),
}));
