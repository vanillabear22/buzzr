import { describe, expect, it } from 'vitest';
import { Action } from './actions.ts';
import { MAX_PLAYERS } from './config.ts';
import { reduce, uniqueName, type ReduceResult } from './reduce.ts';
import { createLobby, State } from './state.ts';

const lobby = () => createLobby('ABCD');

function must(result: ReduceResult): State {
  if (!result.ok) throw new Error(`rule error: ${result.error.code}`);
  return result.state;
}

function join(state: State, id: string, name = id): State {
  return must(reduce(state, { type: 'playerJoin', at: 0, playerId: id, name }));
}

function full(): State {
  let state = lobby();
  for (let i = 0; i < MAX_PLAYERS; i++) state = join(state, `p${i}`, `Игрок${i}`);
  return state;
}

describe('playerJoin', () => {
  it('добавляет игрока с первым цветом, нулевым счётом и connected', () => {
    const state = join(lobby(), 'p1', 'Аня');
    expect(state.players).toEqual([{ id: 'p1', name: 'Аня', color: 0, score: 0, connected: true }]);
  });

  it('не мутирует исходное состояние', () => {
    const before = lobby();
    join(before, 'p1');
    expect(before.players).toEqual([]);
  });

  it('отказывает при 8 игроках: room_full', () => {
    const result = reduce(full(), { type: 'playerJoin', at: 0, playerId: 'extra', name: 'Лишний' });
    expect(result).toMatchObject({ ok: false, error: { code: 'room_full' } });
  });

  it('все 8 цветов разные', () => {
    const colors = full().players.map((p) => p.color);
    expect(new Set(colors).size).toBe(8);
  });

  it('после удаления берёт первый свободный цвет', () => {
    let state = full();
    state = must(reduce(state, { type: 'removePlayer', at: 0, playerId: 'p2' }));
    state = must(reduce(state, { type: 'removePlayer', at: 0, playerId: 'p5' }));
    state = join(state, 'new1');
    state = join(state, 'new2');
    expect(state.players.find((p) => p.id === 'new1')?.color).toBe(2);
    expect(state.players.find((p) => p.id === 'new2')?.color).toBe(5);
  });

  it('дубль имени получает суффикс', () => {
    let state = join(lobby(), 'p1', 'Аня');
    state = join(state, 'p2', 'аня');
    state = join(state, 'p3', 'Аня');
    expect(state.players.map((p) => p.name)).toEqual(['Аня', 'аня 2', 'Аня 3']);
  });

  it('повторный id → already_joined', () => {
    const state = join(lobby(), 'p1');
    expect(reduce(state, { type: 'playerJoin', at: 0, playerId: 'p1', name: 'x' })).toMatchObject({
      ok: false,
      error: { code: 'already_joined' },
    });
  });
});

describe('uniqueName', () => {
  it('обрезает базу, чтобы вместе с суффиксом уместиться в 24 символа', () => {
    const long = 'a'.repeat(24);
    const result = uniqueName(long, [long]);
    expect(result).toHaveLength(24);
    expect(result.endsWith(' 2')).toBe(true);
  });
});

describe('spectatorJoin', () => {
  it('добавляет зрителя', () => {
    const state = must(reduce(full(), { type: 'spectatorJoin', at: 0, spectatorId: 's1', name: 'Зритель' }));
    expect(state.spectators).toEqual([{ id: 's1', name: 'Зритель', connected: true }]);
  });

  it('id, занятый игроком, → already_joined', () => {
    const state = join(lobby(), 'p1');
    expect(reduce(state, { type: 'spectatorJoin', at: 0, spectatorId: 'p1', name: 'x' })).toMatchObject({
      ok: false,
      error: { code: 'already_joined' },
    });
  });
});

describe('removeSpectator', () => {
  it('удаляет зрителя', () => {
    let state = must(reduce(lobby(), { type: 'spectatorJoin', at: 0, spectatorId: 's1', name: 'Зритель' }));
    state = must(reduce(state, { type: 'removeSpectator', at: 0, spectatorId: 's1' }));
    expect(state.spectators).toEqual([]);
  });

  it('неизвестный зритель → participant_not_found', () => {
    const result = reduce(lobby(), { type: 'removeSpectator', at: 0, spectatorId: 'nope' });
    expect(result).toMatchObject({ ok: false, error: { code: 'participant_not_found' } });
  });
});

describe('setConnected', () => {
  it('меняет флаг игрока, не трогая остальных', () => {
    const state = must(reduce(join(join(lobby(), 'p1'), 'p2'), { type: 'setConnected', at: 0, id: 'p1', connected: false }));
    expect(state.players.map((p) => p.connected)).toEqual([false, true]);
  });

  it('меняет флаг зрителя', () => {
    let state = must(reduce(lobby(), { type: 'spectatorJoin', at: 0, spectatorId: 's1', name: 'З' }));
    state = must(reduce(state, { type: 'setConnected', at: 0, id: 's1', connected: false }));
    expect(state.spectators[0]?.connected).toBe(false);
  });

  it('неизвестный id → participant_not_found', () => {
    expect(reduce(lobby(), { type: 'setConnected', at: 0, id: 'x', connected: true })).toMatchObject({
      ok: false,
      error: { code: 'participant_not_found' },
    });
  });
});

describe('removePlayer', () => {
  it('удаляет игрока', () => {
    const state = must(reduce(join(lobby(), 'p1'), { type: 'removePlayer', at: 0, playerId: 'p1' }));
    expect(state.players).toEqual([]);
  });

  it('неизвестный игрок → player_not_found', () => {
    expect(reduce(lobby(), { type: 'removePlayer', at: 0, playerId: 'x' })).toMatchObject({
      ok: false,
      error: { code: 'player_not_found' },
    });
  });

  it('вне лобби → not_in_lobby', () => {
    const state = { ...join(lobby(), 'p1'), phase: { kind: 'playing' } } as unknown as State;
    expect(reduce(state, { type: 'removePlayer', at: 0, playerId: 'p1' })).toMatchObject({
      ok: false,
      error: { code: 'not_in_lobby' },
    });
  });
});

describe('renamePlayer', () => {
  it('переименовывает; свой же текущий ник не считается дублем', () => {
    let state = join(join(lobby(), 'p1', 'Аня'), 'p2', 'Боря');
    state = must(reduce(state, { type: 'renamePlayer', at: 0, playerId: 'p1', name: 'Аня' }));
    expect(state.players[0]?.name).toBe('Аня');
    state = must(reduce(state, { type: 'renamePlayer', at: 0, playerId: 'p2', name: 'Аня' }));
    expect(state.players[1]?.name).toBe('Аня 2');
  });

  it('неизвестный игрок → player_not_found', () => {
    expect(reduce(lobby(), { type: 'renamePlayer', at: 0, playerId: 'x', name: 'Я' })).toMatchObject({
      ok: false,
      error: { code: 'player_not_found' },
    });
  });
});

describe('selectPack', () => {
  it('выбирает пакет', () => {
    const state = must(reduce(lobby(), { type: 'selectPack', at: 0, pack: { id: 'pk', name: 'Пакет' } }));
    expect(state.pack).toEqual({ id: 'pk', name: 'Пакет' });
  });

  it('вне лобби → not_in_lobby', () => {
    const state = { ...lobby(), phase: { kind: 'playing' } } as unknown as State;
    expect(reduce(state, { type: 'selectPack', at: 0, pack: { id: 'pk', name: 'П' } })).toMatchObject({
      ok: false,
      error: { code: 'not_in_lobby' },
    });
  });
});

describe('схемы', () => {
  it('Action обрезает пробелы в имени и отклоняет пустое/длинное', () => {
    const base = { type: 'playerJoin', at: 1, playerId: 'p' };
    expect(Action.parse({ ...base, name: '  Аня ' })).toMatchObject({ name: 'Аня' });
    expect(Action.safeParse({ ...base, name: '   ' }).success).toBe(false);
    expect(Action.safeParse({ ...base, name: 'a'.repeat(25) }).success).toBe(false);
    expect(Action.safeParse({ type: 'unknown', at: 1 }).success).toBe(false);
  });

  it('State переживает JSON-круг и валидируется схемой', () => {
    const state = join(lobby(), 'p1', 'Аня');
    expect(State.parse(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(State.safeParse({ ...state, code: 'abcd' }).success).toBe(false);
  });
});
