import { describe, expect, it } from 'vitest';
import { createTokenStore, type KeyValueStorage } from './tokens.ts';

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('createTokenStore', () => {
  it('хранит сессию ведущего', () => {
    const store = createTokenStore(memoryStorage());
    expect(store.getHost()).toBeNull();
    store.setHost({ code: 'ABCD', hostToken: 'h' });
    expect(store.getHost()).toEqual({ code: 'ABCD', hostToken: 'h' });
    store.clearHost();
    expect(store.getHost()).toBeNull();
  });

  it('токены игроков раздельны по коду комнаты', () => {
    const store = createTokenStore(memoryStorage());
    store.setPlayer('ABCD', { playerId: 'p1', token: 't1' });
    store.setPlayer('WXYZ', { playerId: 'p2', token: 't2' });
    store.clearPlayer('ABCD');
    expect(store.getPlayer('ABCD')).toBeNull();
    expect(store.getPlayer('WXYZ')).toEqual({ playerId: 'p2', token: 't2' });
  });

  it('помнит последнее введённое имя', () => {
    const store = createTokenStore(memoryStorage());
    expect(store.getName()).toBeNull();
    store.setName('Аня');
    store.setName('Вера');
    expect(store.getName()).toBe('Вера');
  });

  it('испорченное значение читается как отсутствующее', () => {
    const storage = memoryStorage();
    storage.setItem('buzzr:host', '{не json');
    storage.setItem('buzzr:player:ABCD', JSON.stringify({ playerId: 1 }));
    storage.setItem('buzzr:name', JSON.stringify(''));
    const store = createTokenStore(storage);
    expect(store.getName()).toBeNull();
    expect(store.getHost()).toBeNull();
    expect(store.getPlayer('ABCD')).toBeNull();
  });

  it('ошибки хранилища не бросаются', () => {
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    const store = createTokenStore(broken);
    expect(() => store.setHost({ code: 'ABCD', hostToken: 'h' })).not.toThrow();
    expect(store.getHost()).toBeNull();
    expect(() => store.clearPlayer('ABCD')).not.toThrow();
    expect(() => store.setName('Аня')).not.toThrow();
    expect(store.getName()).toBeNull();
  });
});
