import { describe, expect, it } from 'vitest';
import { reduce } from './reduce.ts';
import { createLobby, type State } from './state.ts';
import { HostView, PlayerView, ScreenView } from './views.ts';
import { toHostView, toPlayerView, toScreenView, toSpectatorView } from './views.ts';

function sample(): State {
  let state = createLobby('ABCD');
  const actions = [
    { type: 'playerJoin', at: 0, playerId: 'p1', name: 'Аня' },
    { type: 'playerJoin', at: 0, playerId: 'p2', name: 'Боря' },
    { type: 'spectatorJoin', at: 0, spectatorId: 's1', name: 'Зритель' },
    { type: 'selectPack', at: 0, pack: { id: 'pk', name: 'Пакет' } },
  ] as const;
  for (const action of actions) {
    const result = reduce(state, action);
    if (!result.ok) throw new Error(result.error.code);
    state = result.state;
  }
  return state;
}

describe('views', () => {
  it('хост видит всех, зрителей и пакет', () => {
    const view = toHostView(sample());
    expect(HostView.parse(view)).toEqual(view);
    expect(view.players).toHaveLength(2);
    expect(view.spectators).toEqual([{ id: 's1', name: 'Зритель', connected: true }]);
    expect(view.pack).toEqual({ id: 'pk', name: 'Пакет' });
  });

  it('экран видит игроков и число зрителей, но не их данные', () => {
    const view = toScreenView(sample());
    expect(ScreenView.parse(view)).toEqual(view);
    expect(view.spectatorCount).toBe(1);
    expect(JSON.stringify(view)).not.toContain('Зритель');
  });

  it('зритель видит то же, что экран', () => {
    expect(toSpectatorView(sample())).toEqual(toScreenView(sample()));
  });

  it('игрок видит себя и список', () => {
    const view = toPlayerView(sample(), 'p2');
    expect(view).not.toBeNull();
    expect(PlayerView.parse(view)).toEqual(view);
    expect(view?.me.name).toBe('Боря');
    expect(view?.players.map((p) => p.name)).toEqual(['Аня', 'Боря']);
  });

  it('неизвестный игрок → null', () => {
    expect(toPlayerView(sample(), 'nope')).toBeNull();
  });

  it('токены не попадают ни в одно представление', () => {
    // токены живут вне State (RoomService); проверяем, что в представлениях нет ни ключей token, ни значений
    const state = sample();
    const tainted = { ...state, hostToken: 'SECRET-HOST', players: state.players.map((p) => ({ ...p, token: 'SECRET-P' })) };
    const views = [
      toHostView(tainted as State),
      toScreenView(tainted as State),
      toSpectatorView(tainted as State),
      toPlayerView(tainted as State, 'p1'),
    ];
    for (const view of views) {
      expect(JSON.stringify(view)).not.toMatch(/token|SECRET/i);
    }
  });

  it('представления не делят ссылки с состоянием', () => {
    const state = sample();
    const view = toHostView(state);
    expect(view.players[0]).not.toBe(state.players[0]);
    expect(view.pack).not.toBe(state.pack);
  });

  it('pack: null остаётся null', () => {
    expect(toScreenView(createLobby('ABCD')).pack).toBeNull();
  });
});
