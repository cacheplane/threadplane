import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  globalSetup: require.resolve('./global-setup-impl'),
  use: {
    baseURL: 'http://127.0.0.1:4407',
    viewport: { width: 390, height: 840 },
  },
  timeout: 20000,
});
