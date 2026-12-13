import { describe, expect, it } from 'vitest';
import { priceOptions } from './price-options.ts';

describe('priceOptions', () => {
  it('шаг даёт кнопки от min до max', () => {
    expect(priceOptions({ min: 200, max: 1000, step: 200 })).toEqual([200, 400, 600, 800, 1000]);
  });

  it('без шага — только min и max', () => {
    expect(priceOptions({ min: 100, max: 500, step: 0 })).toEqual([100, 500]);
  });

  it('одна цена — одна кнопка', () => {
    expect(priceOptions({ min: 300, max: 300, step: 0 })).toEqual([300]);
  });

  it('max вне шага добавляется в конец', () => {
    expect(priceOptions({ min: 100, max: 450, step: 100 })).toEqual([100, 200, 300, 400, 450]);
  });

  it('слишком много цен — поле ввода', () => {
    expect(priceOptions({ min: 1, max: 1000, step: 1 })).toBeNull();
  });
});
