import { defineConfig } from '@playwright/test';
export default defineConfig({
  workers: 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  use: {
    baseURL: 'http://localhost:5492',
    viewport: { width: 375, height: 760 },
  },
});
