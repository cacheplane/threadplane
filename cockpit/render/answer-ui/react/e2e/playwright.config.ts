import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  globalSetup: '../../angular/e2e/global-setup-impl.ts',
  use: {
    baseURL: 'http://127.0.0.1:4650',
    viewport: { width: 390, height: 840 },
  },
  timeout: 20000,
});
