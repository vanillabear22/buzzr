import { describe, expect, it } from 'vitest';
import { CallError } from '../ack.ts';
import { hostErrorState } from './host-session-error.ts';

describe('hostErrorState', () => {
  it('host_not_local → not_local без повторов', () => {
    expect(hostErrorState(new CallError('host_not_local', ''))).toEqual({ status: 'not_local' });
  });

  it('прочие ошибки → error с текстом', () => {
    const state = hostErrorState(new CallError('timeout', ''));
    expect(state.status).toBe('error');
    expect(hostErrorState(new CallError('forbidden', '')).status).toBe('error');
    expect(hostErrorState(new Error('x')).status).toBe('error');
  });
});
