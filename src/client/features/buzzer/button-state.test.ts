import { describe, expect, it } from 'vitest';
import { ButtonState } from '../../../shared/game/index.ts';
import { describeButton } from './button-state.ts';
import { placeOf } from '../../lib/ranking.ts';

describe('describeButton', () => {
  it('задаёт подпись для каждого состояния', () => {
    expect(describeButton('closed').label).toBe('Ждите');
    expect(describeButton('open').label).toBe('ЖМИ!');
    expect(describeButton('penalty').label).toBe('Фальстарт');
    expect(describeButton('pressed').label).toBe('Нажато');
    expect(describeButton('answering').label).toBe('Отвечайте!');
    expect(describeButton('excluded').label).toBe('Вы уже отвечали');
  });

  it('нажатие разрешено только в closed (фальстарт решает сервер) и open', () => {
    const pressable = ButtonState.options.filter((state) => describeButton(state).canPress);
    expect(pressable).toEqual(['closed', 'open']);
  });

  it('closed выглядит неактивной, open яркой', () => {
    expect(describeButton('closed').variant).toBe('idle');
    expect(describeButton('open').variant).toBe('ready');
  });
});

describe('placeOf', () => {
  const players = [
    { id: 'a', score: 300 },
    { id: 'b', score: 500 },
    { id: 'c', score: 300 },
    { id: 'd', score: -100 },
  ];

  it('считает место по очкам', () => {
    expect(placeOf(players, 'b')).toBe(1);
    expect(placeOf(players, 'd')).toBe(4);
  });

  it('при равном счёте место общее', () => {
    expect(placeOf(players, 'a')).toBe(2);
    expect(placeOf(players, 'c')).toBe(2);
  });
});
