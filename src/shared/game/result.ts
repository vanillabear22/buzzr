import type { RuleError } from './errors.ts';
import type { State } from './state.ts';

export type ReduceResult = { ok: true; state: State } | { ok: false; error: RuleError };
