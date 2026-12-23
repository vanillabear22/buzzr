import { isLoopback } from './src/server/transport/loopback.ts';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const SERVER_URL = 'http://localhost:3000';

/** Компиляция сообщений в типизированные функции `m.key()` (см. src/client/i18n). */
const PARAGLIDE = {
  project: './project.inlang',
  outdir: './src/client/i18n/paraglide',
  strategy: ['baseLocale' as const],
  emitTsDeclarations: true,
};

export default defineConfig({
  plugins: [{
    name: 'local-editor',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/editor') && !isLoopback(req.socket.remoteAddress ?? '')) {
          res.statusCode = 403;
          res.end();
          return;
        }
        next();
      });
    },
  }, react(), tailwindcss(), paraglideVitePlugin(PARAGLIDE)],
  resolve: { alias: { '@': fileURLToPath(new URL('./src/client', import.meta.url)) } },
  build: { outDir: 'dist/client', emptyOutDir: true },
  server: {
    port: 5173,
    // QR в dev ведёт на 5173 (`--public-port`), поэтому другой порт недопустим.
    strictPort: true,
    host: true,
    proxy: {
      '/socket.io': { target: SERVER_URL, ws: true },
      '/media': { target: SERVER_URL },
      '/api': { target: SERVER_URL },
    },
  },
});
