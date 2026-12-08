import { beforeEach, describe, expect, it } from 'vitest';
import type { PlayerView } from '../../shared/game/index.ts';
import { useGameStore } from './store.ts';

const view: PlayerView = {
  serverNow: 0,
  code: 'ABCD',
  me: { id: 'p1', name: 'Аня', color: 0, score: 0, connected: true },
  players: [],
  pack: null,
  phase: { kind: 'lobby' },
};

describe('store', () => {
  beforeEach(() => useGameStore.setState({ player: null, removed: false }));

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
