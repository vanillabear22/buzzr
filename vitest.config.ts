import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** Порог из AGENTS.md: reducer, правила и siq-парсер покрыты тестами не менее чем на 80%. */
const CORE_THRESHOLD = { lines: 80, branches: 80, functions: 80, statements: 80 };

export default defineConfig({
  // Сообщения компилирует `pnpm i18n` (скрипты test/coverage/test:watch): Vite-плагин Paraglide ломает vitest 5.
  resolve: { alias: { '@': fileURLToPath(new URL('./src/client', import.meta.url)) } },
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
      thresholds: {
        'src/shared/siq/**': CORE_THRESHOLD,
        'src/shared/pack/**': CORE_THRESHOLD,
      },
    },
  },
});
