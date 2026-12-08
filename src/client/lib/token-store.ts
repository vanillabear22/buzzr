import { createTokenStore, type TokenStore } from './tokens.ts';

/** Токены в localStorage браузера; если он недоступен — в памяти страницы. */
function createBrowserTokenStore(): TokenStore {
  try {
    return createTokenStore(window.localStorage);
  } catch {
    const memory = new Map<string, string>();
    return createTokenStore({
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => void memory.set(key, value),
      removeItem: (key) => void memory.delete(key),
    });
  }
}

export const tokens: TokenStore = createBrowserTokenStore();
