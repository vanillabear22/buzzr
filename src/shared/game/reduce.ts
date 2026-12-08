import type { Action } from './actions.ts';
import { MAX_PLAYERS, PLAYER_COLOR_COUNT, PLAYER_NAME_MAX_LENGTH } from './config.ts';
import type { RuleError } from './errors.ts';
import type { State } from './state.ts';

export type ReduceResult = { ok: true; state: State } | { ok: false; error: RuleError };

function fail(code: RuleError['code'], message: string): ReduceResult {
  return { ok: false, error: { code, message } };
}

function ok(state: State): ReduceResult {
  return { ok: true, state };
}

/** Первый свободный цвет игрока. Вызывается, только пока игроков меньше MAX_PLAYERS. */
export function firstFreeColor(state: State): number {
  const used = new Set(state.players.map((player) => player.color));
  for (let color = 0; color < PLAYER_COLOR_COUNT; color++) {
    if (!used.has(color)) return color;
  }
  throw new Error('no free color');
}

/**
 * Имя, уникальное среди игроков (без учёта регистра): при совпадении добавляется суффикс « 2», « 3»…
 * Зрители в сравнении не участвуют.
 */
export function uniqueName(name: string, taken: readonly string[]): string {
  const lower = new Set(taken.map((item) => item.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = name.slice(0, PLAYER_NAME_MAX_LENGTH - suffix.length).trimEnd() + suffix;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

const NOT_IN_LOBBY = 'Это действие доступно только в лобби.';

export function reduce(state: State, action: Action): ReduceResult {
  switch (action.type) {
    case 'playerJoin': {
      if (state.players.length >= MAX_PLAYERS) return fail('room_full', 'В комнате уже максимум игроков.');
      if (isKnownId(state, action.playerId)) return fail('already_joined', 'Участник уже в комнате.');
      const name = uniqueName(action.name, state.players.map((player) => player.name));
      const player = { id: action.playerId, name, color: firstFreeColor(state), score: 0, connected: true };
      return ok({ ...state, players: [...state.players, player] });
    }
    case 'spectatorJoin': {
      if (isKnownId(state, action.spectatorId)) return fail('already_joined', 'Участник уже в комнате.');
      const spectator = { id: action.spectatorId, name: action.name, connected: true };
      return ok({ ...state, spectators: [...state.spectators, spectator] });
    }
    case 'setConnected': {
      const { id, connected } = action;
      if (state.players.some((player) => player.id === id)) {
        return ok({
          ...state,
          players: state.players.map((player) => (player.id === id ? { ...player, connected } : player)),
        });
      }
      if (state.spectators.some((spectator) => spectator.id === id)) {
        return ok({
          ...state,
          spectators: state.spectators.map((spectator) => (spectator.id === id ? { ...spectator, connected } : spectator)),
        });
      }
      return fail('participant_not_found', 'Участник не найден.');
    }
    case 'removeSpectator': {
      if (!state.spectators.some((spectator) => spectator.id === action.spectatorId)) {
        return fail('participant_not_found', 'Зритель не найден.');
      }
      return ok({ ...state, spectators: state.spectators.filter((spectator) => spectator.id !== action.spectatorId) });
    }
    case 'removePlayer': {
      if (!isLobby(state)) return fail('not_in_lobby', NOT_IN_LOBBY);
      if (!state.players.some((player) => player.id === action.playerId)) {
        return fail('player_not_found', 'Игрок не найден.');
      }
      return ok({ ...state, players: state.players.filter((player) => player.id !== action.playerId) });
    }
    case 'renamePlayer': {
      if (!state.players.some((player) => player.id === action.playerId)) {
        return fail('player_not_found', 'Игрок не найден.');
      }
      const others = state.players.filter((player) => player.id !== action.playerId).map((player) => player.name);
      const name = uniqueName(action.name, others);
      return ok({
        ...state,
        players: state.players.map((player) => (player.id === action.playerId ? { ...player, name } : player)),
      });
    }
    case 'selectPack': {
      if (!isLobby(state)) return fail('not_in_lobby', NOT_IN_LOBBY);
      return ok({ ...state, pack: action.pack });
    }
  }
}

function isLobby(state: State): boolean {
  return state.phase.kind === 'lobby';
}

function isKnownId(state: State, id: string): boolean {
  return state.players.some((player) => player.id === id) || state.spectators.some((spectator) => spectator.id === id);
}
