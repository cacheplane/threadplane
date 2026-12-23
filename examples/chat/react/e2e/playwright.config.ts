import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../../../..');

export default defineConfig({
  testDir: '.',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  outputDir: resolve(__dirname, 'test-results'),
  use: {
    baseURL: 'http://127.0.0.1:4341',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: {
    // The built app, the real Python graph and aimock replay: see serve.mjs.
    command: 'node examples/chat/react/e2e/serve.mjs',
    cwd: root,
    // Answers once `langgraph dev` has loaded the graph.
    url: 'http://127.0.0.1:4341/__ready',
    timeout: 240_000,
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 20_000 },
  },
});
