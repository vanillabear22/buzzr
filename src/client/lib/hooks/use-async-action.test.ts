import { describe, expect, it } from 'vitest';
import { CallError } from '../ack.ts';
import { createActionRunner } from './use-async-action.ts';

function setup() {
  const log: string[] = [];
  const runner = createActionRunner({
    onBusy: (busy) => log.push(`busy:${busy}`),
    onError: (message) => log.push(`error:${message}`),
  });
  return { runner, log };
}

describe('createActionRunner', () => {
  it('возвращает значение и выставляет busy на время действия', async () => {
    const { runner, log } = setup();
    await expect(runner.run(async () => 42)).resolves.toEqual({ ok: true, value: 42 });
    expect(log).toEqual(['busy:true', 'error:null', 'busy:false']);
  });

  it('повторный вызов во время выполнения игнорируется', async () => {
    const { runner } = setup();
    let release: () => void = () => {};
    let calls = 0;
    const first = runner.run(
      () => new Promise<void>((resolve) => { calls += 1; release = resolve; }),
    );
    const second = await runner.run(async () => { calls += 1; });
    expect(second).toEqual({ ok: false, ignored: true });
    release();
    await first;
    expect(calls).toBe(1);
    await expect(runner.run(async () => 'again')).resolves.toEqual({ ok: true, value: 'again' });
  });

  it('ошибка: текст через describe, исходная ошибка в результате, блокировка снимается', async () => {
    const { runner, log } = setup();
    const error = new CallError('no_pack', '');
    const result = await runner.run(() => Promise.reject(error));
    expect(result).toEqual({ ok: false, ignored: false, error });
    expect(log).toContain('error:Сначала выберите пакет.');
    expect(log.at(-1)).toBe('busy:false');
    await expect(runner.run(async () => 1)).resolves.toMatchObject({ ok: true });
  });

  it('следующий run и clearError сбрасывают ошибку', async () => {
    const { runner, log } = setup();
    await runner.run(() => Promise.reject(new Error('x')));
    runner.clearError();
    expect(log.at(-1)).toBe('error:null');
  });
});
