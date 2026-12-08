import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const SERVER_URL = 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
