// Posters use the bundled replay. Only record-hero-live.config.ts needs a model.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '**/record-hero-poster.record.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 240_000,
  use: {
    baseURL: 'http://localhost:4200',
    viewport: { width: 1200, height: 720 },
  },
  webServer: {
    command: 'npx nx serve examples-chat-angular --port 4200',
    url: 'http://localhost:4200/hero',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  outputDir: './.record-output',
});
