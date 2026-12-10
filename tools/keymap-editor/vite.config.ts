import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { configApi } from './server/configApi.ts';

export default defineConfig({
  plugins: [react(), configApi()],
  server: { host: '127.0.0.1', port: 5173 },
  build: { chunkSizeWarningLimit: 1000 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
