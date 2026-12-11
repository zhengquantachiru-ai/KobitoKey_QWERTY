import { defineConfig } from '@playwright/test';
import { SANDBOX, resetSandbox } from './e2e/sandbox.ts';

// 本物の config/ ではなく、コピーした設定（.e2e-sandbox/）に対してエディタを起動する
if (!process.env.TEST_WORKER_INDEX) resetSandbox();

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 30_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5174',
    channel: 'msedge',
    viewport: { width: 1440, height: 1000 },
    locale: 'ja-JP',
    acceptDownloads: true,
  },
  webServer: {
    command: 'npx vite --port 5174 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:5174',
    reuseExistingServer: false,
    env: { KEYMAP_EDITOR_SANDBOX: SANDBOX, KEYMAP_EDITOR_FLASH_MOCK: '1' },
  },
});
