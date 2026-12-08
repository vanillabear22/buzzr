import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';

const port = '3100';
const baseURL = `http://127.0.0.1:${port}`;
const outputDir = 'test-results';

export default defineConfig({
  testDir: './e2e',
  outputDir,
  timeout: 60_000,
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node dist/server/server/main.js',
    url: `${baseURL}/host`,
    reuseExistingServer: false,
    env: {
      PORT: port,
      PUBLIC_PORT: port,
      CLIENT_DIR: resolve('dist/client'),
      DATA_DIR: resolve(outputDir, 'server-data'),
    },
  },
});
