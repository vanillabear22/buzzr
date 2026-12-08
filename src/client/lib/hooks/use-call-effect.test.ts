import { describe, expect, it, vi } from 'vitest';
import { watchCall } from './use-call-effect.ts';

describe('watchCall', () => {
  it('передаёт результат и ошибку', async () => {
    const onResult = vi.fn();
    const onError = vi.fn();
    watchCall(Promise.resolve(1), () => ({ onResult, onError }));
    watchCall(Promise.reject(new Error('x')), () => ({ onResult, onError }));
    await Promise.resolve();
    await Promise.resolve();
    expect(onResult).toHaveBeenCalledWith(1);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('после cancel ответ игнорируется', async () => {
    const onResult = vi.fn();
    const onError = vi.fn();
    const cancel = watchCall(Promise.resolve(1), () => ({ onResult, onError }));
    const cancelFailed = watchCall(Promise.reject(new Error('x')), () => ({ onResult, onError }));
    cancel();
    cancelFailed();
    await Promise.resolve();
    await Promise.resolve();
    expect(onResult).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('ошибка без onError не роняет', async () => {
    watchCall(Promise.reject(new Error('x')), () => ({ onResult: () => {} }));
    await Promise.resolve();
  });
});
