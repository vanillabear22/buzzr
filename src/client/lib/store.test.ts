import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type HostView, type PlayerView } from '../../shared/game/index.ts';
import { useGameStore } from './store.ts';

const view: PlayerView = {
  serverNow: 0,
  code: 'ABCD',
  me: { id: 'p1', name: 'Аня', color: 0, score: 0, connected: true },
  players: [],
  showPlayerScores: true,
  pack: null,
  hostMode: 'human',
  phase: { kind: 'lobby' },
  hostConnected: true,
  say: null,
  rating: null,
};

describe('store', () => {
  beforeEach(() => useGameStore.setState({ connected: false, host: null, hostReady: false, player: null, removed: false }));

  it('пульт после разрыва ждёт новое view от возобновлённой сессии даже для того же пакета', () => {
    const host: HostView = {
      serverNow: 0,
      code: 'ABCD',
      players: [],
      pack: { id: 'pack1', name: 'Пакет' },
      mediaContext: null,
      claims: [],
      phase: { kind: 'lobby' },
      canUndo: false,
      hostMode: 'human',
      settings: DEFAULT_SETTINGS,
      roundTimer: null,
      hostConnected: true,
      rating: null,
    };
    const store = useGameStore.getState();
    store.setConnected(true);
    store.setHost(host);
    expect(useGameStore.getState().hostReady).toBe(true);

    store.setConnected(false);
    store.setConnected(true);
    expect(useGameStore.getState()).toMatchObject({ connected: true, host, hostReady: false });

    store.setHost(host);
    expect(useGameStore.getState().hostReady).toBe(true);
  });

  it('после замера часов view не перезаписывают сдвиг; обрыв возвращает грубый сдвиг по view', () => {
    const store = useGameStore.getState();
    store.setConnected(true);
    store.setClockOffset(1234);
    store.setPlayer({ ...view, serverNow: Date.now() + 99_999 });
    expect(useGameStore.getState()).toMatchObject({ clockOffset: 1234, clockSynced: true });
    store.setConnected(false);
    store.setPlayer({ ...view, serverNow: Date.now() + 50_000 });
    expect(useGameStore.getState().clockSynced).toBe(false);
    expect(useGameStore.getState().clockOffset).toBeGreaterThan(40_000);
  });

  it('clearRemoved не стирает view игрока, пришедший до ack входа', () => {
    useGameStore.getState().setPlayer(view);
    useGameStore.getState().markRemoved();
    expect(useGameStore.getState().player).toBeNull();
    useGameStore.getState().setPlayer(view);
    useGameStore.getState().clearRemoved();
    expect(useGameStore.getState().player).toEqual(view);
    expect(useGameStore.getState().removed).toBe(false);
  });
});
