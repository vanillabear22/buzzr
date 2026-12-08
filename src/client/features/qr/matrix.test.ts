import { describe, expect, it } from 'vitest';
import { modulesToPath } from './matrix.ts';

describe('modulesToPath', () => {
  it('рисует только тёмные модули', () => {
    expect(modulesToPath(2, [1, 0, 0, 1])).toBe('M0 0h1v1h-1zM1 1h1v1h-1z');
  });

  it('пустая матрица — пустой путь', () => {
    expect(modulesToPath(2, [0, 0, 0, 0])).toBe('');
  });
});
